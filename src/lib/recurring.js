// Recurring items: a rule holds an entry without its id, date and time, how often it repeats, and
// the next date it falls due. Due items are only added when the user confirms them.
import {check,id} from './model.js'

export const frequencies={weekly:'Weekly',monthly:'Monthly',yearly:'Yearly'}
export const recurringKinds={expense:'expenses',deposit:'deposits',transfer:'transfers'}
const entryVersions={expense:5,deposit:2,transfer:3}
const validDate=date=>typeof date==='string' && /^\d{4}-\d\d-\d\d$/.test(date) && new Date(date+'T00:00:00Z').toJSON()?.slice(0,10)===date

const daysIn=(year,month)=>new Date(Date.UTC(year,month+1,0)).getUTCDate()
// The occurrence after `date`. Months and years keep the start's day, or the last day of a shorter
// month: a rule starting on the 31st falls on 28 or 29 February, then on 31 March.
export function nextDate(rule,date) {
  const [year,month,day]=date.split('-').map(Number), anchor=Number(rule.start.slice(8))
  const at=(y,m)=>new Date(Date.UTC(y,m,Math.min(anchor,daysIn(y,m)))).toJSON().slice(0,10)
  if(rule.frequency==='weekly') return new Date(Date.UTC(year,month-1,day+7)).toJSON().slice(0,10)
  if(rule.frequency==='monthly') return at(year,month)
  return at(year+1,month-1)
}
// Builds a rule from a saved entry, which counts as the first occurrence.
export function ruleFrom(kind,entry,frequency) {
  check(Object.hasOwn(frequencies,frequency),'Choose how often it repeats.')
  const {id:_,version,date,time,claim,...fields}=entry
  const rule={version:1,id:id(),kind,frequency,start:date,next:'',time,paused:false,entry:fields}
  rule.next=nextDate(rule,date)
  return rule
}
// The entry a rule produces on `date`. Expenses never carry a claim.
export function occurrence(rule,date,ruleId=id()) {
  const entry={...rule.entry,version:entryVersions[rule.kind],id:ruleId,date,time:rule.time}
  if(rule.kind==='expense') entry.claim=null
  return entry
}
// Occurrences from each rule's next date through `today` (at most `limit` per rule), oldest first,
// for rules not paused.
// Active (not paused) rules that take from or pay into an account: the ones to pause when it is archived.
export const rulesUsingAccount=(data,accountId)=>(data.recurring ?? []).filter(rule=>!rule.paused &&
  [rule.entry.accountId,rule.entry.from,rule.entry.to].includes(accountId))
export function dueItems(data,today,limit=60) {
  const items=[]
  for(const rule of data.recurring ?? []) {
    if(rule.paused) continue
    for(let date=rule.next, n=0; date<=today && n<limit; date=nextDate(rule,date), n++) items.push({rule,date})
  }
  return items.sort((a,b)=>a.date.localeCompare(b.date))
}
// Adds one due occurrence or skips it; either way the rule moves on. `amount` (and for a transfer
// between currencies, `received`) replace the rule's amounts for this occurrence only.
export function settle(data,ruleId,date,add,amount,received) {
  const rule=data.recurring.find(r=>r.id===ruleId)
  check(rule && rule.next===date,'This item was already handled.')
  if(add) {
    const entry=occurrence(rule,date)
    if(amount!==undefined) {
      entry.amount=amount
      if(rule.kind==='transfer') entry.received=received ?? amount
    }
    data[recurringKinds[rule.kind]].push(entry)
  }
  rule.next=nextDate(rule,date)
  return data
}
// Checks rule fields, then checks each rule's next entry as if it were saved, with `validate`.
export function validateRecurring(data,validate) {
  check(Array.isArray(data.recurring),'Missing recurring items.')
  const ids=new Set(), probe={...data,recurring:[]}
  for(const key of Object.values(recurringKinds)) probe[key]=[...data[key]]
  for(const r of data.recurring) {
    check(r?.version===1 && typeof r.id==='string' && r.id.trim() && !ids.has(r.id) && Object.hasOwn(recurringKinds,r.kind) &&
      Object.hasOwn(frequencies,r.frequency) && validDate(r.start) && validDate(r.next) && r.next>r.start &&
      typeof r.paused==='boolean' && r.entry && typeof r.entry==='object' && !Array.isArray(r.entry),'Invalid recurring item.')
    check(['id','version','date','time','claim'].every(key=>!Object.hasOwn(r.entry,key)),'Invalid recurring item.')
    ids.add(r.id)
    probe[recurringKinds[r.kind]].push(occurrence(r,r.next,'recurring:'+r.id))
  }
  if(data.recurring.length) validate(probe)
}
