export function groupExpenses(data, view, search = '') {
  const names = new Map(data.categories.map(c => [c.id, c.name]))
  const payments=new Map((data.paymentTypes ?? []).map(p=>[p.id,p.name]))
  const query = search.trim().toLocaleLowerCase()
  const groups = new Map()
  const newestFirst = data.expenses.slice().reverse().sort((a,b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
  for (const expense of newestFirst) {
    const category = names.get(expense.categoryId)
    if (query && ![expense.name, expense.note, category].some(value => value.toLocaleLowerCase().includes(query))) continue
    const key = view === 'payment' ? payments.get(expense.paymentId) ?? 'Unspecified' : view === 'category' ? category : view === 'day' ? expense.date : expense.date.slice(0,7)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(expense)
  }
  return (view === 'category' || view === 'payment') ? [...groups].sort(([a],[b]) => a.localeCompare(b)) : [...groups]
}

export function shiftMonth(month, step) {
  const date = new Date(month+'-01T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth()+step)
  return date.toISOString().slice(0,7)
}

export function monthlyLedger(expenses, month) {
  const records = expenses.filter(e => e.date.slice(0,7) === month)
  return {records, totals:currencyTotals(records)}
}

export const netExpense = e => e.amount - (e.claim?.received ?? 0)

export function currencyTotals(records) {
  const totals = new Map()
  for (const e of records) {
    totals.set(e.currency, (totals.get(e.currency) ?? 0n) + BigInt(netExpense(e)))
  }
  return totals
}

export function categoryBreakdown(records,currency) {
  return spendingBreakdown(records,currency,"categoryId").map(({id:categoryId,...slice})=>({categoryId,...slice}))
}
export function spendingBreakdown(records,currency,field) {
  const amounts=new Map()
  let total=0n
  for(const e of records) {
    if(e.currency!==currency) continue
    const amount=BigInt(netExpense(e))
    if(amount===0n) continue
    amounts.set(e[field],(amounts.get(e[field]) ?? 0n)+amount)
    total+=amount
  }
  return [...amounts].map(([id,amount])=>({
    id, amount, percent:Number(amount)/Number(total)*100
  })).sort((a,b)=>a.amount===b.amount?0:a.amount>b.amount?-1:1)
}

// Past expenses that fit the amount being typed, in the same currency: the same amount first, then
// amounts within 10%, nearest first. Expenses in `categoryId` (the chosen tile) come before others,
// then the most used, then the most recent. One suggestion per name and category, with the payment
// type and account of its latest use. Expenses saved without a name are left out.
export function amountSuggestions(expenses,value,currency,categoryId,{limit=4,spread=0.1}={}) {
  if(!(value>0)) return []
  const groups=new Map()
  for(const e of expenses) {
    const name=e.name.trim()
    if(!name || e.currency!==currency) continue
    const gap=Math.abs(e.amount-value)
    if(gap>value*spread) continue
    const key=name.toLocaleLowerCase()+'\u0000'+e.categoryId
    const item=groups.get(key)
    const newer=!item || (e.date+e.time)>=(item.date+item.time)
    if(!item) groups.set(key,{name,categoryId:e.categoryId,gap,count:1,date:e.date,time:e.time,amount:e.amount,paymentId:e.paymentId ?? null,accountId:e.accountId ?? null})
    else {
      item.count++; item.gap=Math.min(item.gap,gap)
      if(newer) Object.assign(item,{name,date:e.date,time:e.time,amount:e.amount,paymentId:e.paymentId ?? null,accountId:e.accountId ?? null})
    }
  }
  const order=(a,b)=>(a.gap>0)-(b.gap>0) || (b.categoryId===categoryId)-(a.categoryId===categoryId)
    || a.gap-b.gap || b.count-a.count || (b.date+b.time).localeCompare(a.date+a.time)
  return [...groups.values()].sort(order).slice(0,limit)
    .map(({name,categoryId,amount,paymentId,accountId})=>({name,categoryId,amount,paymentId,accountId}))
}

export function spendingComparison(expenses,month,currency,today) {
  const previous=shiftMonth(month,-1)
  const partial=month===today.slice(0,7)
  const cutoff=partial?today.slice(8):'31'
  let current=0n, prior=0n, hasPrior=false
  for(const e of expenses) {
    if(e.currency!==currency || e.date.slice(8)>cutoff) continue
    const period=e.date.slice(0,7)
    if(period===month) current+=BigInt(netExpense(e))
    if(period===previous) {prior+=BigInt(netExpense(e)); hasPrior=true}
  }
  return {difference:current-prior,hasPrior,partial}
}

const dayMilliseconds=86400000
function dayNumber(date) {return Date.parse(date+'T00:00:00Z')/dayMilliseconds}
function dateFromDay(day) {return new Date(day*dayMilliseconds).toISOString().split('T')[0]}

export function calendarMonth(month) {
  const start=month+'-01', end=new Date(start+'T00:00:00Z')
  end.setUTCMonth(end.getUTCMonth()+1,0)
  return {kind:'month',start,end:end.toISOString().split('T')[0]}
}

export function lastThirtyDays(today) {
  return {kind:'rolling',start:dateFromDay(dayNumber(today)-29),end:today}
}

export const withinRange=(date,range)=>date>=range.start && date<=range.end

export function compareRange(expenses,range,currency,today) {
  if(range.kind==='month') return spendingComparison(expenses,range.start.slice(0,7),currency,today)
  const first=dayNumber(range.start), length=dayNumber(range.end)-first+1
  let difference=0n, hasPrior=false
  for(const e of expenses) {
    if(e.currency!==currency) continue
    const day=dayNumber(e.date)
    if(day>=first && day<first+length) difference+=BigInt(netExpense(e))
    if(day>=first-length && day<first) {difference-=BigInt(netExpense(e)); hasPrior=true}
  }
  return {difference,hasPrior,partial:false}
}

// One list of expenses, money in and transfers, so the Ledger can show and filter all of them.
export const activityKinds=['expense','deposit','transfer']
export function activityEntries(data) {
  const accounts=new Map(data.accounts.map(a=>[a.id,a]))
  const categories=new Map(data.categories.map(c=>[c.id,c.name]))
  const payments=new Map(data.paymentTypes.map(p=>[p.id,p.name]))
  return [
    ...data.expenses.map(e=>({kind:'expense',record:e,date:e.date,time:e.time,currency:e.currency,amount:netExpense(e),
      category:categories.get(e.categoryId),payment:payments.get(e.paymentId) ?? 'Unspecified',text:[e.name,e.note,categories.get(e.categoryId)]})),
    ...data.deposits.map(d=>{
      const account=accounts.get(d.accountId)
      return {kind:'deposit',record:d,date:d.date,time:d.time ?? '',currency:account.currency,amount:d.amount,account,text:[d.source,account.name]}
    }),
    ...data.transfers.map(t=>{
      const from=accounts.get(t.from), to=accounts.get(t.to)
      return {kind:'transfer',record:t,date:t.date,time:t.time ?? '',currency:from.currency,amount:t.amount,received:t.received,receivedCurrency:to.currency,from,to,text:[from.name,to.name]}
    })
  ]
}

const kindLabels={deposit:'Money in',transfer:'Transfers'}
export function groupActivity(entries,view,search='') {
  const query=search.trim().toLocaleLowerCase()
  const groups=new Map()
  const newestFirst=entries.slice().reverse().sort((a,b)=>b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
  for(const entry of newestFirst) {
    if(query && !entry.text.some(value=>value.toLocaleLowerCase().includes(query))) continue
    const label=view==='day'?entry.date:entry.kind==='expense'?entry[view]:kindLabels[entry.kind]
    const key=view==='day'?label:entry.kind+':'+label
    if(!groups.has(key)) groups.set(key,{key,label,kind:view==='day'?null:entry.kind,entries:[]})
    groups.get(key).entries.push(entry)
  }
  const list=[...groups.values()]
  if(view!=='day') list.sort((a,b)=>activityKinds.indexOf(a.kind)-activityKinds.indexOf(b.kind) || a.label.localeCompare(b.label))
  return list
}

// Totals per currency for one kind. Expenses are net of reimbursements received.
export function activityTotals(entries,kind) {
  const totals=new Map()
  for(const entry of entries) if(entry.kind===kind) totals.set(entry.currency,(totals.get(entry.currency) ?? 0n)+BigInt(entry.amount))
  return totals
}

// The currencies the ledger uses: those of expenses and accounts (money in and transfers take
// their accounts' currencies), sorted. The title bar offers them when there are two or more.
export function currenciesInUse(data) {
  return [...new Set([...data.expenses.map(e=>e.currency),...data.accounts.map(a=>a.currency)])].sort()
}
// Whether an entry belongs to a currency; '' means every currency. A transfer between two
// currencies belongs to both.
export const inCurrency=(entry,code)=>!code || entry.currency===code || entry.receivedCurrency===code
// Items ordered by how often their id appears in `used`, most used first; ties keep their order.
export function byUse(items,used) {
  const count=new Map(); for(const id of used) if(id) count.set(id,(count.get(id) ?? 0)+1)
  return items.map((item,i)=>({item,i,n:count.get(item.id) ?? 0})).sort((a,b)=>b.n-a.n || a.i-b.i).map(x=>x.item)
}
