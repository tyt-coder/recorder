// Insights for the Analytics page: a projection for the month, categories above their usual level and
// expenses that look regular but aren't recurring yet. Pure functions over expenses; amounts are integer
// minor units (BigInt) after any reimbursement received, one currency at a time. Ported from Recorder Lab.
import {netExpense,shiftMonth} from './ledger.js'

const dayMs=86400000
const dayNumber=date=>Date.parse(date+'T00:00:00Z')/dayMs
const daysIn=month=>new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate()
const spent=(expenses,currency)=>expenses.filter(e=>e.currency===currency && netExpense(e)>0)
// The months before `month`, oldest first.
const before=(month,count)=>Array.from({length:count},(_,i)=>shiftMonth(month,i-count))
// The middle value; for an even count, the lower of the two middle values' average, in whole minor units.
export function median(values) {
  if(!values.length) return 0n
  const sorted=[...values].sort((a,b)=>a<b?-1:a>b?1:0), mid=sorted.length>>1
  return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2n
}
// How far into `month` we are on `today`: the whole month once it is over, null before it starts.
export function monthProgress(month,today) {
  const days=daysIn(month), now=today.slice(0,7)
  if(month>now) return null
  return {days,day:month<now?days:Number(today.slice(8,10)),complete:month<now}
}
// Totals per month in `months`, counting only days up to `throughDay` of each month (all by default).
function monthTotals(expenses,currency,months,throughDay=31,fromDay=1) {
  const totals=new Map(months.map(m=>[m,0n]))
  for(const e of spent(expenses,currency)) {
    const m=e.date.slice(0,7), day=Number(e.date.slice(8,10))
    if(totals.has(m) && day>=fromDay && day<=throughDay) totals.set(m,totals.get(m)+BigInt(netExpense(e)))
  }
  return months.map(m=>totals.get(m))
}

// Spent so far in `month`, a projection for the whole month and a typical month.
// The projection is spent so far plus the median spending after today's day in the `lookback` months
// before, so a one-off purchase or rent paid early isn't stretched over the rest of the month.
// The typical month is the median whole month, months with nothing spent counting as 0.
export function monthForecast(expenses,currency,month,today,lookback=6) {
  const progress=monthProgress(month,today)
  if(!progress) return null
  const history=before(month,lookback)
  const [soFar]=monthTotals(expenses,currency,[month])
  const rest=progress.complete?0n:median(monthTotals(expenses,currency,history,31,progress.day+1))
  return {...progress,soFar,projected:soFar+rest,typical:median(monthTotals(expenses,currency,history)),
    hasHistory:spent(expenses,currency).some(e=>e.date.slice(0,7)>=history[0] && e.date.slice(0,7)<month)}
}

// Categories well above their usual level in `month`, largest first.
// Usual is the median of the same days (1 to today's day) in the `lookback` months before, so a month
// under way is compared fairly. A category is listed when it is at least `ratio` times its usual level
// and at least `minShare` of the month's spending so far. `times` is null for one new this month.
export function unusualCategories(expenses,currency,month,today,{lookback=6,ratio=1.3,minShare=0.05}={}) {
  const progress=monthProgress(month,today)
  if(!progress) return []
  const history=before(month,lookback), now=new Map(), past=new Map()
  for(const e of spent(expenses,currency)) {
    const m=e.date.slice(0,7), amount=BigInt(netExpense(e))
    if(Number(e.date.slice(8,10))>progress.day) continue
    if(m===month) now.set(e.categoryId,(now.get(e.categoryId) ?? 0n)+amount)
    const index=history.indexOf(m)
    if(index>=0) {
      if(!past.has(e.categoryId)) past.set(e.categoryId,history.map(()=>0n))
      past.get(e.categoryId)[index]+=amount
    }
  }
  let total=0n
  for(const amount of now.values()) total+=amount
  const out=[]
  for(const [categoryId,amount] of now) {
    const usual=median(past.get(categoryId) ?? [])
    // Compared in thousandths, with integers only.
    if(amount*1000n<BigInt(Math.round(minShare*1000))*total) continue
    if(amount*1000n<BigInt(Math.round(ratio*1000))*usual) continue
    out.push({categoryId,amount,usual,times:usual>0n?Number(amount*100n/usual)/100:null})
  }
  return out.sort((a,b)=>a.amount<b.amount?1:a.amount>b.amount?-1:0)
}

// The key expenses are grouped by: the name in lower case without punctuation.
export const nameKey=name=>name.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const frequencies=[['weekly',6,8],['monthly',26,35],['yearly',350,380]]

// Expenses that repeat weekly, monthly or yearly at a steady amount but aren't recurring yet.
// Grouped by name, a group needs at least `minCount` entries, a median gap that fits a frequency, amounts
// within `maxSpread` of their median, and an entry within the last two gaps (so a cancelled subscription
// stops being suggested). Names of recurring expenses and the `dismissed` keys are left out.
export function recurringSuggestions(expenses,recurring,currency,today,dismissed=[],{minCount=3,maxSpread=0.15}={}) {
  const skip=new Set([...dismissed,...recurring.filter(r=>r.kind==='expense').map(r=>nameKey(r.entry.name ?? ''))])
  const groups=new Map()
  for(const e of spent(expenses,currency)) {
    if(e.date>today) continue
    const key=nameKey(e.name)
    if(!key || skip.has(currency+'|'+key) || skip.has(key)) continue
    if(!groups.has(key)) groups.set(key,[])
    groups.get(key).push(e)
  }
  const out=[]
  for(const [key,items] of groups) {
    if(items.length<minCount) continue
    items.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0)
    const gaps=items.slice(1).map((e,i)=>dayNumber(e.date)-dayNumber(items[i].date))
    const gap=Number(median(gaps.map(BigInt)))
    const frequency=frequencies.find(([,low,high])=>gap>=low && gap<=high)?.[0]
    if(!frequency) continue
    const amounts=items.map(e=>BigInt(netExpense(e))), typical=median(amounts)
    const spread=amounts.reduce((m,a)=>{const d=a>typical?a-typical:typical-a; return d>m?d:m},0n)
    if(spread*1000n>BigInt(Math.round(maxSpread*1000))*typical) continue
    const last=items.at(-1)
    if(dayNumber(today)-dayNumber(last.date)>2*gap) continue
    out.push({key:currency+'|'+key,name:last.name,frequency,count:items.length,typical,last:last.date,categoryId:last.categoryId})
  }
  return out.sort((a,b)=>a.typical<b.typical?1:a.typical>b.typical?-1:a.name.localeCompare(b.name))
}
