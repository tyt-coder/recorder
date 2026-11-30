export function groupExpenses(data, view, search = '') {
  const names = new Map(data.categories.map(c => [c.id, c.name]))
  const query = search.trim().toLocaleLowerCase()
  const groups = new Map()
  const newestFirst = data.expenses.slice().reverse().sort((a,b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
  for (const expense of newestFirst) {
    const category = names.get(expense.categoryId)
    if (query && ![expense.name, expense.note, category].some(value => value.toLocaleLowerCase().includes(query))) continue
    const key = view === 'category' ? category : view === 'day' ? expense.date : expense.date.slice(0,7)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(expense)
  }
  return view === 'category' ? [...groups].sort(([a],[b]) => a.localeCompare(b)) : [...groups]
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

export function currencyTotals(records) {
  const totals = new Map()
  for (const e of records) {
    totals.set(e.currency, (totals.get(e.currency) ?? 0n) + BigInt(e.amount))
  }
  return totals
}

export function categoryBreakdown(records,currency) {
  const amounts=new Map()
  let total=0n
  for(const e of records) {
    if(e.currency!==currency) continue
    const amount=BigInt(e.amount)
    amounts.set(e.categoryId,(amounts.get(e.categoryId) ?? 0n)+amount)
    total+=amount
  }
  return [...amounts].map(([categoryId,amount])=>({
    categoryId, amount, percent:Number(amount)/Number(total)*100
  })).sort((a,b)=>a.amount===b.amount?0:a.amount>b.amount?-1:1)
}
