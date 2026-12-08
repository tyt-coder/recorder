import {check,decimal} from './model.js'

export function balances(data) {
  const totals=new Map(data.accounts.map(a=>[a.id,BigInt(a.opening)]))
  for(const e of data.expenses) if(e.accountId) {
    totals.set(e.accountId,totals.get(e.accountId)-BigInt(e.amount)+BigInt(e.claim?.received ?? 0))
  }
  for(const d of data.deposits) totals.set(d.accountId,totals.get(d.accountId)+BigInt(d.amount))
  for(const t of data.transfers) {
    totals.set(t.from,totals.get(t.from)-BigInt(t.amount))
    totals.set(t.to,totals.get(t.to)+BigInt(t.amount))
  }
  return totals
}
export function balanceText(value,currency) {
  return currency+' '+(value<0n?'-':'')+decimal(value<0n?-value:value,currency)
}
export function validateAccounts(data) {
  const collections=['accounts','goals','transfers']
  if(data.version>=8) collections.push('deposits')
  for(const key of collections) {
    const ids=new Set()
    check(Array.isArray(data[key]),'Missing '+key+'.')
    for(const item of data[key]) {
      check(item?.version===1 && typeof item.id==='string' && item.id.trim() && !ids.has(item.id),'Invalid '+key+' record.')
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
    for(const p of a.paymentIds) {
      check(data.paymentTypes.some(type=>type.id===p) && !assigned.has(p),'A payment type can default to only one account.')
      assigned.add(p)
    }
  }
  if(data.version>=8) for(const d of data.deposits) {
    check(accounts.has(d.accountId) && typeof d.source==='string' && d.source.trim(),'A deposit needs a receiving account and source.')
    check(Number.isSafeInteger(d.amount) && d.amount>0 && validDate(d.date),'Invalid deposit amount or date.')
  }
  const linked=new Set()
  for(const g of data.goals) {
    check(accounts.has(g.accountId) && !linked.has(g.accountId) && typeof g.name==='string' && g.name.trim() && Number.isSafeInteger(g.target) && g.target>0,'Choose an unused goal account, a name and a positive target.')
    linked.add(g.accountId)
  }
  for(const t of data.transfers) {
    check(accounts.has(t.from) && accounts.has(t.to) && t.from!==t.to && accounts.get(t.from).currency===accounts.get(t.to).currency,'Transfers need two different accounts in the same currency.')
    check(Number.isSafeInteger(t.amount) && t.amount>0 && validDate(t.date),'Invalid transfer amount or date.')
  }
  for(const e of data.expenses) check(e.accountId===null || accounts.get(e.accountId)?.currency===e.currency,'Expense account must match the expense currency.')
}

function validDate(date) {
  return typeof date==='string' && /^\d{4}-\d\d-\d\d$/.test(date) && new Date(date+'T00:00:00Z').toJSON()?.slice(0,10)===date
}

export const canTransfer=data=>data.accounts.some(a=>data.accounts.some(b=>a.id!==b.id && a.currency===b.currency))
