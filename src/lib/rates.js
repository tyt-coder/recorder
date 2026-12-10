// Exchange rates for showing amounts in one currency. Display only: stored amounts never change.
// Rates live in settings.rates as {base, values:{CODE:{rate,date,source}}}, where rate is a
// decimal string meaning "1 CODE = rate base". The base itself is 1. Money stays in integer
// minor units; a conversion multiplies by scaled integers and rounds half away from zero.
import {check,digits} from './model.js'

export const ORIGINAL=Symbol('original')
// The stored record behind a converted copy, or the record itself.
export const original=record=>record?.[ORIGINAL] ?? record
export const emptyRates=base=>({base,values:{}})
export const rateSources=['manual','ecb']
const SCALE=12
const rateText=/^(?:0|[1-9]\d{0,11})(?:\.\d{1,12})?$/

// A rate typed by the user ("4.42", "0,2262") as a canonical decimal string, or an error.
export function parseRate(text) {
  const value=String(text).trim().replace(',','.')
  check(rateText.test(value) && /[1-9]/.test(value),'Enter a rate above 0, like 4.42.')
  return value.replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')
}
const scaled=rate=>{const [whole,fraction='']=rate.split('.'); return BigInt(whole+fraction.padEnd(SCALE,'0').slice(0,SCALE))}
// The scaled value of 1 unit of `code` in the base, or null when there is no rate.
function unit(rates,code) {
  if(code===rates.base) return 10n**BigInt(SCALE)
  const entry=rates.values[code]
  return entry?scaled(entry.rate):null
}
export const canConvert=(rates,from,to)=>from===to || (unit(rates,from)!==null && unit(rates,to)!==null)
// `amount` minor units of `from` in minor units of `to`, or null without both rates.
export function convert(amount,from,to,rates) {
  if(from===to) return amount
  const a=unit(rates,from), b=unit(rates,to)
  if(a===null || b===null) return null
  const top=BigInt(amount)*a*10n**BigInt(digits(to)), bottom=b*10n**BigInt(digits(from))
  const sign=top<0n?-1n:1n, size=sign*top
  return Number(sign*((size*2n+bottom)/(bottom*2n)))
}

// Settings check for schema 15 and later.
export function validateRates(settings) {
  const r=settings.rates
  check(r && typeof r==='object' && typeof r.values==='object' && r.values && !Array.isArray(r.values),'Invalid exchange rates.')
  digits(r.base)
  for(const [code,entry] of Object.entries(r.values)) {
    digits(code)
    check(code!==r.base && entry && rateText.test(entry.rate) && /[1-9]/.test(entry.rate) && rateSources.includes(entry.source)
      && /^\d{4}-\d\d-\d\d$/.test(entry.date),'Invalid exchange rate for '+code+'.')
  }
}
// Sets one rate typed by the user.
export function setRate(rates,code,text,date) {
  const values={...rates.values}
  if(String(text).trim()==='') delete values[code]
  else values[code]={rate:parseRate(text),date,source:'manual'}
  return {...rates,values}
}
// Moves the rates onto a new base, when the new base has a rate; otherwise keeps them as they are.
export function rebase(rates,base) {
  if(base===rates.base) return rates
  const pivot=rates.values[base]
  if(!pivot) return rates
  const p=scaled(pivot.rate), one=10n**BigInt(SCALE), values={}
  for(const [code,entry] of Object.entries(rates.values)) if(code!==base) values[code]={...entry,rate:fromScaled(scaled(entry.rate)*one/p)}
  values[rates.base]={rate:fromScaled(one*one/p),date:pivot.date,source:pivot.source}
  return {base,values}
}
function fromScaled(n) {
  const s=n.toString().padStart(SCALE+1,'0'), whole=s.slice(0,-SCALE), fraction=s.slice(-SCALE).replace(/0+$/,'')
  return fraction?whole+'.'+fraction:whole
}
// Rates from a Frankfurter /latest response ({base, date, rates:{CODE: units of CODE per 1 base}}),
// for the enabled currencies it has. Returns the new rates and the codes it had no rate for.
export function fromFrankfurter(rates,json,enabled) {
  check(json && json.base===rates.base && /^\d{4}-\d\d-\d\d$/.test(json.date) && json.rates && typeof json.rates==='object','The rate service sent an unexpected reply.')
  const values={...rates.values}, missing=[]
  for(const code of enabled) {
    if(code===rates.base) continue
    const perBase=json.rates[code]
    if(!(typeof perBase==='number' && perBase>0 && Number.isFinite(perBase))) {missing.push(code); continue}
    values[code]={rate:parseRate(String(Number((1/perBase).toPrecision(7)))),date:json.date,source:'ecb'}
  }
  return {rates:{...rates,values},missing}
}

// A copy of the ledger with every amount that can be converted shown in `to`. Records whose
// currency has no rate keep their own currency, so a filter on `to` leaves them out. Each copy
// points to its stored record through ORIGINAL; edits must always use original(record).
export function convertedData(data,to) {
  const rates=data.settings.rates
  const money=(value,from)=>convert(value,from,to,rates)
  const copy=(record,changes)=>Object.assign({...record,...changes},{[ORIGINAL]:record})
  const accounts=new Map(data.accounts.map(a=>[a.id,a])), currencyOf=id=>accounts.get(id)?.currency
  const can=code=>canConvert(rates,code,to)
  return {...data,
    expenses:data.expenses.map(e=>!can(e.currency) || e.currency===to?e:copy(e,{currency:to,amount:money(e.amount,e.currency),
      claim:e.claim && {...e.claim,expected:money(e.claim.expected,e.currency),received:e.claim.received===null?null:money(e.claim.received,e.currency)}})),
    accounts:data.accounts.map(a=>!can(a.currency) || a.currency===to?a:copy(a,{currency:to,opening:money(a.opening,a.currency)})),
    deposits:data.deposits.map(d=>{const c=currencyOf(d.accountId); return !can(c) || c===to?d:copy(d,{amount:money(d.amount,c)})}),
    adjustments:data.adjustments.map(x=>{const c=currencyOf(x.accountId); return !can(c) || c===to?x:copy(x,{amount:money(x.amount,c)})}),
    goals:data.goals.map(g=>{const c=currencyOf(g.accountId); return !can(c) || c===to?g:copy(g,{target:money(g.target,c)})}),
    transfers:data.transfers.map(t=>{
      const from=currencyOf(t.from), into=currencyOf(t.to)
      if((!can(from) || from===to) && (!can(into) || into===to)) return t
      return copy(t,{amount:can(from)?money(t.amount,from):t.amount,received:can(into)?money(t.received,into):t.received})
    })}
}
// Whether a record shown in `to` was converted from another currency.
export const isConverted=record=>!!record?.[ORIGINAL]
