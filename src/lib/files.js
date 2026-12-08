import {amount,category,check,decimal,id,migrate,validate} from './model.js'
// Version 2: every transaction with a Type column. Version 1 files (expenses only) still import.
const header = ['date','time','type','name','category','account','to account','currency','amount','received currency','received amount','note']
const oldHeader = ['date','name','category','currency','amount','note']
const types = {expense:'Expense',deposit:'Money in',transfer:'Transfer',fix:'Balance fix',value:'Value update'}
// Prefix spreadsheet formulas and escape literal leading apostrophes reversibly.
const dangerous = /^[\s]*[=+@-]|^[\t\r\n']/
const safe = s => dangerous.test(s) ? "'"+s : s
const unsafe = s => s.startsWith("'") && dangerous.test(s.slice(1)) ? s.slice(1) : s
// A signed amount as a decimal, for balance fixes and value updates that lower a balance.
const signed = (n,currency) => (n<0?'-':'')+decimal(Math.abs(n),currency)
export function csv(data) {
  const names = new Map(data.categories.map(c=>[c.id,c.name])), accounts = new Map(data.accounts.map(a=>[a.id,a]))
  const name = accountId => accounts.get(accountId)?.name ?? ''
  const rows = [
    ...data.expenses.map(e=>[e.date,e.time,types.expense,e.name,names.get(e.categoryId),name(e.accountId),'',e.currency,decimal(e.amount,e.currency),'','',e.note]),
    ...data.deposits.map(d=>{const c=accounts.get(d.accountId).currency; return [d.date,d.time,types.deposit,d.source,'',name(d.accountId),'',c,decimal(d.amount,c),'','','']}),
    ...data.transfers.map(t=>{
      const from=accounts.get(t.from).currency, to=accounts.get(t.to).currency
      return [t.date,t.time,types.transfer,'','',name(t.from),name(t.to),from,decimal(t.amount,from),to,decimal(t.received,to),'']
    }),
    ...data.adjustments.map(a=>{const account=accounts.get(a.accountId); return [a.date,a.time,account.type==='investment'?types.value:types.fix,'','',account.name,'',account.currency,signed(a.amount,account.currency),'','','']})
  ].sort((a,b)=>a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))
  // Only free text can start a formula; dates, types, currencies and amounts are written by the app.
  const text = new Set([3,4,5,6,11])
  return '\uFEFF'+[header,...rows.map(row=>row.map((s,i)=>text.has(i)?safe(s):s))].map(row=>row.map(s=>'"'+s.replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n'
}
function rows(input) {
  const result = [], text = input.replace(/^\uFEFF/,'')
  let row = [], cell = '', quoted = false, closed = false
  for (let i=0;i<text.length;i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (text[i+1] === '"') {cell += '"'; i++}
      else {quoted=false; closed=true}
    } else if (ch === ',' || ch === '\n' || ch === '\r') {
      row.push(cell); cell=''; closed=false
      if (ch !== ',') {
        if (ch === '\r' && text[i+1] === '\n') i++
        result.push(row); row=[]
      }
    } else {
      check(!closed && (ch !== '"' || !cell),'Malformed CSV field.')
      if (ch === '"') quoted=true
      else cell+=ch
    }
  }
  check(!quoted,'Unclosed CSV quote.')
  if (row.length || cell || closed) result.push([...row,cell])
  return result
}
// Appends every row, or throws and changes nothing. Accounts are matched by name and must already exist.
export function importCSV(current,text) {
  const [labels,...records] = rows(text)
  const old = JSON.stringify(labels) === JSON.stringify(oldHeader)
  check(old || JSON.stringify(labels) === JSON.stringify(header),'Expected CSV columns: '+header.join(', ')+'.')
  const next = structuredClone(current)
  const findAccount = label => {
    if (!label) return null
    const account = next.accounts.find(a=>a.name.toLowerCase()===label.trim().toLowerCase())
    check(account,'No account named '+label+'. Add it in Accounts, then import again.')
    return account
  }
  const requireAccount = label => {check(label,'Money in, transfers and balance fixes need an account.'); return findAccount(label)}
  const inCurrency = (account,currency) => {check(account.currency===currency,account.name+' holds '+account.currency+', not '+currency+'.'); return account}
  for (const fields of records) {
    check(fields.length === labels.length,'Each CSV row needs '+labels.length+' columns.')
    const [date,time,type,name,label,from,to,currency,value,receivedCurrency,received,note] = old
      ? [fields[0],'',types.expense,fields[1],fields[2],'','',fields[3],fields[4],'','',fields[5]].map(unsafe)
      : fields.map(unsafe)
    if (type === types.expense) {
      const cname = label.trim()
      let c = next.categories.find(c=>c.name.toLowerCase() === cname.toLowerCase())
      if (!c) {c=category(cname); next.categories.push(c)}
      if (!next.settings.enabled.includes(currency)) next.settings.enabled.push(currency)
      const account = findAccount(from)
      if (account) inCurrency(account,currency)
      next.expenses.push({version:5,accountId:account?.id ?? null,paymentId:null,claim:null,time,id:id(),date,name,categoryId:c.id,currency,amount:amount(value,currency),note})
    } else if (type === types.deposit) {
      const account = inCurrency(requireAccount(from),currency)
      next.deposits.push({version:2,id:id(),accountId:account.id,source:name,amount:amount(value,currency),date,time})
    } else if (type === types.transfer) {
      const source = inCurrency(requireAccount(from),currency), target = inCurrency(requireAccount(to),receivedCurrency)
      next.transfers.push({version:3,id:id(),from:source.id,to:target.id,amount:amount(value,currency),received:amount(received,receivedCurrency),date,time})
    } else {
      check(type === types.fix || type === types.value,'Unknown type '+type+'. Use '+Object.values(types).join(', ')+'.')
      const account = inCurrency(requireAccount(from),currency)
      const n = value.startsWith('-') ? -amount(value.slice(1),currency) : value === '0' || /^0\.0+$/.test(value) ? 0 : amount(value,currency)
      next.adjustments.push({version:2,id:id(),accountId:account.id,amount:n,date,time})
    }
  }
  return validate(next)
}
// How many entries an import added, for the confirmation before saving.
export const added = (before,after) => ['expenses','deposits','transfers','adjustments'].reduce((n,key)=>n+after[key].length-before[key].length,0)
export const restore = text => migrate(JSON.parse(text))
