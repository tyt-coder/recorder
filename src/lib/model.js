export const currencies = Intl.supportedValuesOf('currency')
export const id = () => crypto.randomUUID()
export const localDate = (d = new Date()) => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
export function check(ok, message) { if (!ok) throw new Error(message) }
export function digits(currency) {
  check(currencies.includes(currency), 'Choose a supported currency.')
  return new Intl.NumberFormat('en', {style:'currency',currency}).resolvedOptions().maximumFractionDigits
}
export function amount(text,currency) {
  const places = digits(currency)
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text)
  check(match && (match[2] || '').length <= places, 'Enter a positive amount with up to '+places+' decimal places.')
  const n = Number(match[1]+(match[2] || '').padEnd(places,'0'))
  check(Number.isSafeInteger(n) && n > 0,'Amount is outside the supported range.')
  return n
}
export function decimal(n,currency) {
  const p = digits(currency), s = String(n).padStart(p+1,'0')
  return p ? s.slice(0,-p)+'.'+s.slice(-p) : s
}
export function category(name) { return {version:1,id:id(),name:name.trim()} }
export function initial() {
  return {version:1,categories:['Food & drink','Transport','Shopping','Bills','Other'].map(category),expenses:[],
    settings:{version:1,currency:'USD',created:Date.now(),lastExport:null}}
}
export function validate(data) {
  const validText = s => typeof s === 'string' && !!s.trim()
  const timestamp = n => Number.isSafeInteger(n) && n >= 0
  check(data?.version === 1 && Array.isArray(data.categories) && Array.isArray(data.expenses),'Unsupported backup format.')
  const s = data.settings
  check(s?.version === 1 && timestamp(s.created) && (s.lastExport === null || timestamp(s.lastExport)), 'Invalid settings.')
  digits(s.currency)
  const names = new Set(), cats = new Set(), ids = new Set()
  for (const c of data.categories) {
    check(c?.version === 1 && validText(c.id) && validText(c.name) && c.name === c.name.trim() && !cats.has(c.id) && !names.has(c.name.toLowerCase()),'Category names and IDs must be unique and nonempty.')
    names.add(c.name.toLowerCase()); cats.add(c.id)
  }
  for (const e of data.expenses) {
    check(e?.version === 1 && validText(e.id) && !ids.has(e.id) && validText(e.name) && typeof e.note === 'string' && cats.has(e.categoryId),'Invalid expense or category reference.')
    check(typeof e.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(e.date) && new Date(e.date+'T00:00:00Z').toJSON()?.slice(0,10) === e.date,'Invalid expense date.')
    check(Number.isSafeInteger(e.amount) && e.amount > 0,'Invalid expense amount.')
    digits(e.currency); ids.add(e.id)
  }
  return data
}
