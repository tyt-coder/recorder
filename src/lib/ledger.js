export function groupExpenses(data, view, search = '') {
  const names = new Map(data.categories.map(c => [c.id, c.name]))
  const query = search.trim().toLocaleLowerCase()
  const groups = new Map()
  const newestFirst = data.expenses.slice().reverse().sort((a,b) => b.date.localeCompare(a.date))
  for (const expense of newestFirst) {
    const category = names.get(expense.categoryId)
    if (query && ![expense.name, expense.note, category].some(value => value.toLocaleLowerCase().includes(query))) continue
    const key = view === 'category' ? category : expense.date.slice(0,7)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(expense)
  }
  return view === 'category' ? [...groups].sort(([a],[b]) => a.localeCompare(b)) : [...groups]
}
