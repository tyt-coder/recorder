// Figures for the Analytics page: quick stats, spending by day and changes against the previous period.
// Pure functions over expenses; amounts are integer minor units (BigInt), one currency at a time.
import {netExpense} from './ledger.js'

const dayMs=86400000
const dayNumber=date=>Date.parse(date+'T00:00:00Z')/dayMs
const dateOf=day=>new Date(day*dayMs).toISOString().slice(0,10)
const spent=(expenses,currency)=>expenses.filter(e=>e.currency===currency && netExpense(e)>0)

// The part of `range` that has happened by `today`, and the stretch before it to compare with. A month
// still under way is compared with the same days of the previous month, as the Ledger's comparison does;
// any other range with the same number of days just before it.
export function comparisonWindows(range,today) {
  const end=range.end>today && range.start<=today?today:range.end
  if(range.kind==='month') {
    const [y,m]=range.start.split('-').map(Number), day=Number(end.slice(8))
    const previous=new Date(Date.UTC(y,m-2,1)), last=new Date(Date.UTC(y,m-1,0)).getUTCDate()
    const month=previous.toISOString().slice(0,7)
    return {current:{start:range.start,end},prior:{start:month+'-01',end:month+'-'+String(Math.min(day,last)).padStart(2,'0')}}
  }
  const first=dayNumber(range.start), length=dayNumber(range.end)-first+1
  return {current:{start:range.start,end},prior:{start:dateOf(first-length),end:dateOf(first-1)}}
}
const inside=(date,window)=>date>=window.start && date<=window.end

// Total, number of expenses, average per day so far and the largest expense in the range.
export function periodStats(expenses,currency,range,today) {
  const list=spent(expenses,currency).filter(e=>inside(e.date,range))
  const {current}=comparisonWindows(range,today)
  const days=Math.max(1,dayNumber(current.end)-dayNumber(current.start)+1)
  let total=0n, largest=null
  for(const e of list) {
    total+=BigInt(netExpense(e))
    if(!largest || netExpense(e)>netExpense(largest)) largest=e
  }
  return {total,count:list.length,days,dailyAverage:(total+BigInt(days)/2n)/BigInt(days),largest}
}

// Spending per day across the range (per month when it spans more than 62 days), with empty days as 0.
export function spendingSeries(expenses,currency,range) {
  const first=dayNumber(range.start), last=dayNumber(range.end), monthly=last-first+1>62
  const keys=[]
  for(let day=first; day<=last; day++) {
    const key=monthly?dateOf(day).slice(0,7):dateOf(day)
    if(keys.at(-1)!==key) keys.push(key)
  }
  const totals=new Map(keys.map(key=>[key,0n]))
  for(const e of spent(expenses,currency)) {
    if(!inside(e.date,range)) continue
    const key=monthly?e.date.slice(0,7):e.date
    totals.set(key,totals.get(key)+BigInt(netExpense(e)))
  }
  return {unit:monthly?'month':'day',points:keys.map(key=>({key,amount:totals.get(key)}))}
}

// What each category (or payment type, by `field`) cost in the comparison window before the range.
export function priorAmounts(expenses,currency,field,range,today) {
  const {prior}=comparisonWindows(range,today), result=new Map()
  for(const e of spent(expenses,currency)) {
    if(!inside(e.date,prior)) continue
    const key=e[field] ?? null
    result.set(key,(result.get(key) ?? 0n)+BigInt(netExpense(e)))
  }
  return result
}

// The change from `before` to `now`, as a whole percentage, or 'new' when nothing was spent before.
export function change(now,before) {
  if(!before) return now?{kind:'new'}:{kind:'same'}
  const percent=Math.round(Number(now-before)/Number(before)*100)
  return {kind:percent>0?'up':percent<0?'down':'same',percent}
}

// The dates a bar covers: one day, or a whole month (YYYY-MM) for long ranges.
export function spanOf(key) {
  if(key.length===10) return {start:key,end:key}
  const [y,m]=key.split('-').map(Number)
  return {start:key+'-01',end:key+'-'+String(new Date(Date.UTC(y,m,0)).getUTCDate()).padStart(2,'0')}
}

// The slice under a point on the donut, given the angle from 12 o'clock going clockwise (0–360).
export function sliceAt(slices,angle) {
  const percent=((angle%360)+360)%360/3.6
  let start=0
  for(const slice of slices) {
    if(percent<start+slice.percent) return slice
    start+=slice.percent
  }
  return slices.at(-1) ?? null
}

// The days of `range` laid out as calendar weeks of seven, starting on `firstDay` (0 Sunday … 6 Saturday).
// Each week is seven ISO dates, with null for the days before or after the range.
export function calendarWeeks(range,firstDay) {
  const first=dayNumber(range.start), last=dayNumber(range.end)
  const weekday=day=>(day+4)%7 // 1970-01-01 was a Thursday
  const weeks=[]
  for(let day=first-(weekday(first)-firstDay+7)%7; day<=last; day+=7)
    weeks.push(Array.from({length:7},(_,i)=>day+i>=first && day+i<=last?dateOf(day+i):null))
  return weeks
}

// How dark a day is shaded, 1 to 5 against the period's highest day; 0 when nothing was spent.
export function shadeStep(amount,max) {
  if(amount<=0n || max<=0n) return 0
  return Math.min(5,Math.max(1,Math.ceil(Number(amount*5000n/max)/1000)))
}
