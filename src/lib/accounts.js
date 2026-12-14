import {check,decimal,digits} from './model.js'

export const accountTypes={bank:['Bank','🏦'],cash:['Cash','💵'],ewallet:['E-wallet','📱'],savings:['Savings','🐷'],credit:['Credit card','💳'],investment:['Investment','📈']}
// How often an investment asks for a value update, in days; 0 never asks (for example a pension).
export const updateIntervals={7:'Every week',30:'Every month',91:'Every 3 months',365:'Every year',0:'Never'}
export function balances(data) {
  const totals=new Map(data.accounts.map(a=>[a.id,BigInt(a.opening)]))
  for(const adj of data.adjustments ?? []) totals.set(adj.accountId,totals.get(adj.accountId)+BigInt(adj.amount))
  for(const e of data.expenses) if(e.accountId) {
    totals.set(e.accountId,totals.get(e.accountId)-BigInt(e.amount)+BigInt(e.claim?.received ?? 0))
  }
  for(const d of data.deposits) totals.set(d.accountId,totals.get(d.accountId)+BigInt(d.amount))
  for(const t of data.transfers) {
    totals.set(t.from,totals.get(t.from)-BigInt(t.amount))
    totals.set(t.to,totals.get(t.to)+BigInt(t.received ?? t.amount))
  }
  return totals
}
export function balanceText(value,currency) {
  return currency+' '+(value<0n?'-':'')+decimal(value<0n?-value:value,currency)
}
export function validateAccounts(data) {
  const collections=['accounts','goals','transfers']
  if(data.version>=8) collections.push('deposits')
  if(data.version>=9) collections.push('adjustments')
  if(data.version>=12) for(const key of ['deposits','transfers','adjustments']) for(const item of data[key] ?? []) check(validTime(item?.time),'Invalid '+key+' time.')
  for(const key of collections) {
    const v=data.version, versions={accounts:v>=14?4:v>=11?3:v>=9?2:1,transfers:v>=12?3:v>=10?2:1,deposits:v>=12?2:1,adjustments:v>=12?2:1}
    const ids=new Set(), version=versions[key] ?? 1
    check(Array.isArray(data[key]),'Missing '+key+'.')
    for(const item of data[key]) {
      check(item?.version===version && typeof item.id==='string' && item.id.trim() && !ids.has(item.id),'Invalid '+key+' record.')
      ids.add(item.id)
    }
  }
  const accounts=new Map(data.accounts.map(a=>[a.id,a]))
  const names=new Set(), assigned=new Set()
  for(const a of data.accounts) {
    check(typeof a.name==='string' && a.name.trim() && !names.has(a.name.trim().toLowerCase()),'Choose a unique account name.')
    names.add(a.name.trim().toLowerCase())
    check(data.settings.enabled.includes(a.currency) && Number.isSafeInteger(a.opening),'Invalid account currency or opening balance.')
    check(Array.isArray(a.paymentIds),'Invalid account payment defaults.')
    if(data.version>=9) check(Object.hasOwn(accountTypes,a.type) && typeof a.archived==='boolean','Invalid account type or archive state.')
    if(data.version>=11) check(typeof a.portfolio==='string' && a.portfolio===a.portfolio.trim() && a.portfolio.length<=40 && (a.type==='investment' || a.portfolio===''),'A portfolio name is up to 40 characters, on investment accounts only.')
    if(data.version>=14) check(Number.isInteger(a.updateEvery) && Object.hasOwn(updateIntervals,a.updateEvery),'Invalid value update reminder.')
    for(const p of a.paymentIds) {
      check(data.paymentTypes.some(type=>type.id===p) && !assigned.has(p),'A payment type can default to only one account.')
      assigned.add(p)
    }
  }
  if(data.version>=8) for(const d of data.deposits) {
    check(accounts.has(d.accountId) && typeof d.source==='string' && d.source.trim(),'A deposit needs a receiving account and source.')
    check(Number.isSafeInteger(d.amount) && d.amount>0 && validDate(d.date),'Invalid deposit amount or date.')
  }
  if(data.version>=9) for(const adj of data.adjustments) {
    // Zero is allowed on investment accounts only: it confirms an unchanged value.
    check(accounts.has(adj.accountId) && Number.isSafeInteger(adj.amount) && (adj.amount!==0 || accounts.get(adj.accountId).type==='investment') && validDate(adj.date),'A balance fix needs an account, a nonzero amount and a date.')
  }
  const linked=new Set()
  for(const g of data.goals) {
    check(accounts.has(g.accountId) && !linked.has(g.accountId) && typeof g.name==='string' && g.name.trim() && Number.isSafeInteger(g.target) && g.target>0,'Choose an unused goal account, a name and a positive target.')
    linked.add(g.accountId)
  }
  for(const t of data.transfers) {
    check(accounts.has(t.from) && accounts.has(t.to) && t.from!==t.to,'Transfers need two different accounts.')
    const sameCurrency=accounts.get(t.from).currency===accounts.get(t.to).currency
    check(Number.isSafeInteger(t.amount) && t.amount>0 && validDate(t.date),'Invalid transfer amount or date.')
    if(data.version>=10) check(Number.isSafeInteger(t.received) && t.received>0 && (!sameCurrency || t.received===t.amount),'The amount received must be positive, and equal the amount sent within one currency.')
    else check(sameCurrency,'Transfers need two accounts in the same currency.')
  }
  for(const e of data.expenses) check(e.accountId===null || accounts.get(e.accountId)?.currency===e.currency,'Expense account must match the expense currency.')
}

const validTime=time=>typeof time==='string' && (time==='' || /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(time))
function validDate(date) {
  return typeof date==='string' && /^\d{4}-\d\d-\d\d$/.test(date) && new Date(date+'T00:00:00Z').toJSON()?.slice(0,10)===date
}

export const activeAccounts=(data,keep=[])=>data.accounts.filter(a=>!a.archived || keep.includes(a.id))
export const canTransfer=data=>activeAccounts(data).length>1

// One account's activity, newest first, with the balance after each entry.
export function accountHistory(data,accountId) {
  const account=data.accounts.find(a=>a.id===accountId), items=[]
  for(const e of data.expenses) if(e.accountId===accountId) items.push({kind:'expense',record:e,date:e.date,time:e.time,delta:(e.claim?.received ?? 0)-e.amount})
  for(const d of data.deposits) if(d.accountId===accountId) items.push({kind:'deposit',record:d,date:d.date,time:d.time ?? '',delta:d.amount})
  for(const t of data.transfers) {
    if(t.from===accountId) items.push({kind:'transfer',record:t,date:t.date,time:t.time ?? '',delta:-t.amount,other:t.to})
    if(t.to===accountId) items.push({kind:'transfer',record:t,date:t.date,time:t.time ?? '',delta:t.received,other:t.from})
  }
  for(const adj of data.adjustments) if(adj.accountId===accountId) items.push({kind:'adjustment',record:adj,date:adj.date,time:adj.time ?? '',delta:adj.amount})
  items.sort((a,b)=>a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
  let balance=BigInt(account.opening)
  for(const item of items) {balance+=BigInt(item.delta); item.balance=balance}
  return items.reverse()
}
// Money in and out of an account in one month. Balance fixes are corrections, so they are left out.
export function monthFlow(history,month) {
  let money=0n, spent=0n
  for(const item of history) if(item.kind!=='adjustment' && item.date.startsWith(month)) {
    if(item.delta>0) money+=BigInt(item.delta); else spent-=BigInt(item.delta)
  }
  return {in:money,out:spent}
}
// Total balance per currency across active accounts. Currencies are never added together.
export function accountTotals(data,totals=balances(data)) {
  const result=new Map()
  for(const a of data.accounts) if(!a.archived) result.set(a.currency,(result.get(a.currency) ?? 0n)+totals.get(a.id))
  return result
}
// The correction that makes an account's balance equal `target`, or null when it already does.
// On an investment account an unchanged value still records a zero change, confirming the value.
export function balanceFix(data,accountId,target,date,time='') {
  const difference=BigInt(target)-balances(data).get(accountId)
  check(Number.isSafeInteger(Number(difference)),'Amount is outside the supported range.')
  const investment=data.accounts.find(a=>a.id===accountId)?.type==='investment'
  return difference===0n && !investment?null:{version:2,id:crypto.randomUUID(),accountId,amount:Number(difference),date,time}
}
// True when anything refers to the account. Such an account can't change currency or be deleted.
export function accountInUse(data,accountId) {
  return data.expenses.some(e=>e.accountId===accountId) || data.deposits.some(d=>d.accountId===accountId) ||
    data.adjustments.some(a=>a.accountId===accountId) || data.goals.some(g=>g.accountId===accountId) ||
    data.transfers.some(t=>t.from===accountId || t.to===accountId) ||
    (data.recurring ?? []).some(r=>[r.entry.accountId,r.entry.from,r.entry.to].includes(accountId))
}
// Exchange rate implied by a transfer: units of `to` currency per one unit of `from` currency.
// Derived from the two amounts the user entered; never stored or fetched.
export function transferRate(sent,fromCurrency,received,toCurrency) {
  return (received/10**digits(toCurrency))/(sent/10**digits(fromCurrency))
}
// Cash (every non-investment account, credit cards subtracting), investments and net worth, each per currency.
export function netWorth(data,totals=balances(data)) {
  const result={cash:new Map(),investments:new Map(),net:new Map()}
  const add=(map,currency,value)=>map.set(currency,(map.get(currency) ?? 0n)+value)
  for(const a of data.accounts) if(!a.archived) {
    add(a.type==='investment'?result.investments:result.cash,a.currency,totals.get(a.id))
    add(result.net,a.currency,totals.get(a.id))
  }
  return result
}
// For an investment account, market changes are its balance fixes. Gain is their total and
// invested is the rest of the value, so value = invested + gain exactly.
export function investmentPerformance(data,accountId,totals=balances(data)) {
  const changes=data.adjustments.filter(a=>a.accountId===accountId)
  const value=totals.get(accountId), gain=changes.reduce((sum,a)=>sum+BigInt(a.amount),0n), invested=value-gain
  // The latest update by date, then time; `updated` is its date and `updatedTime` its time ('' if unknown).
  const latest=changes.reduce((best,a)=>!best || a.date+(a.time ?? '')>best.date+(best.time ?? '')?a:best,null)
  return {value,invested,gain,percent:invested>0n?Number(gain)/Number(invested)*100:null,
    updated:latest?.date ?? null,updatedTime:latest?.time ?? ''}
}
// "7,000.00" or "-1,234,567.890": decimal digits from the currency, thousands separated by commas.
export function formatMoney(value,currency) {
  const [whole,fraction]=decimal(value<0n?-value:value,currency).split('.')
  return (value<0n?'-':'')+whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(fraction===undefined?'':'.'+fraction)
}
// Investment accounts whose value was never updated, or not within their reminder interval of
// `today` (local ISO dates). Accounts set to never remind are left out.
export function valuationsDue(data,today) {
  const day=date=>Date.parse(date+'T00:00:00Z')/86400000
  return data.accounts.filter(a=>a.type==='investment' && !a.archived && a.updateEvery!==0).filter(a=>{
    const updated=investmentPerformance(data,a.id).updated
    return updated===null || day(today)-day(updated)>=(a.updateEvery ?? 7)
  }).map(a=>a.id)
}
// Value, invested and gain for several investment accounts, per currency.
export function portfolioSummary(data,accountIds,totals=balances(data)) {
  const result=new Map()
  for(const id of accountIds) {
    const account=data.accounts.find(a=>a.id===id), p=investmentPerformance(data,id,totals)
    const sum=result.get(account.currency) ?? {value:0n,invested:0n,gain:0n}
    result.set(account.currency,{value:sum.value+p.value,invested:sum.invested+p.invested,gain:sum.gain+p.gain})
  }
  for(const sum of result.values()) sum.percent=sum.invested>0n?Number(sum.gain)/Number(sum.invested)*100:null
  return result
}
// Months from `first` to `last` ('YYYY-MM'), both included.
export function monthsBetween(first,last) {
  const months=[]
  let [y,m]=first.split('-').map(Number)
  while(true) {
    const key=y+'-'+String(m).padStart(2,'0')
    if(key>last) return months
    months.push(key); m++; if(m>12) {m=1; y++}
  }
}
// Every dated change to an account's balance, with the account it changes.
function balanceChanges(data) {
  const changes=[]
  for(const a of data.adjustments) changes.push([a.date,a.accountId,BigInt(a.amount)])
  for(const e of data.expenses) if(e.accountId) changes.push([e.date,e.accountId,BigInt(e.claim?.received ?? 0)-BigInt(e.amount)])
  for(const d of data.deposits) changes.push([d.date,d.accountId,BigInt(d.amount)])
  for(const t of data.transfers) changes.push([t.date,t.from,-BigInt(t.amount)],[t.date,t.to,BigInt(t.received ?? t.amount)])
  return changes.sort((a,b)=>a[0].localeCompare(b[0]))
}
// The first month with an entry on an account that is not archived, or `fallback` without one.
export function firstActiveMonth(data,fallback) {
  const live=new Set(data.accounts.filter(a=>!a.archived).map(a=>a.id))
  const first=balanceChanges(data).find(([,id])=>live.has(id))
  return first && first[0].slice(0,7)<fallback ? first[0].slice(0,7) : fallback
}
// Net worth at the end of each month, per currency, over the accounts that are not archived, as in
// the total on the Accounts tab. Accounts do not record when they were opened, so opening balances
// count from the start. Returns currency → [{month, value}].
export function netWorthSeries(data,months) {
  const live=new Map(data.accounts.filter(a=>!a.archived).map(a=>[a.id,a.currency]))
  const worth=new Map()
  for(const a of data.accounts) if(live.has(a.id)) worth.set(a.currency,(worth.get(a.currency) ?? 0n)+BigInt(a.opening))
  const changes=balanceChanges(data).filter(([,id])=>live.has(id))
  const series=new Map([...worth.keys()].map(c=>[c,[]]))
  let i=0
  for(const month of months) {
    const end=month+'-31'
    for(;i<changes.length && changes[i][0]<=end;i++) {
      const currency=live.get(changes[i][1]); worth.set(currency,worth.get(currency)+changes[i][2])
    }
    for(const [currency,points] of series) points.push({month,value:worth.get(currency)})
  }
  return series
}

// Paying in one currency from an account in another (a Wise SGD balance paying a MYR bill): the
// purchase is kept as a transfer into an account in the purchase's currency and the expense from
// there, both made by one Save. The account to convert into is the one most recently transferred
// into from `fromId` in that currency, else the first active account in it.
export function conversionTarget(data,fromId,currency) {
  const into=new Map(data.accounts.filter(a=>!a.archived && a.type!=='investment' && a.currency===currency && a.id!==fromId).map(a=>[a.id,a]))
  const last=data.transfers.filter(t=>t.from===fromId && into.has(t.to)).sort((a,b)=>(b.date+(b.time ?? '')).localeCompare(a.date+(a.time ?? '')))[0]
  return last?.to ?? [...into.keys()][0] ?? null
}
// The transfer and the expense for such a purchase. `charged` is what left `fromId`, in its own
// currency; the expense's amount is what arrived. The rate is whatever the two amounts make.
export function convertedPurchase(data,expense,fromId,intoId,charged) {
  const from=data.accounts.find(a=>a.id===fromId), into=data.accounts.find(a=>a.id===intoId)
  check(from && into && from.id!==into.id,'Choose the account to convert into.')
  check(into.currency===expense.currency && from.currency!==expense.currency,'Convert into an account in the expense currency.')
  check(Number.isSafeInteger(charged) && charged>0,'Enter the amount charged to '+from.name+'.')
  const transfer={version:3,id:crypto.randomUUID(),from:from.id,to:into.id,amount:charged,received:expense.amount,date:expense.date,time:expense.time}
  return {transfer,expense:{...expense,accountId:into.id}}
}
