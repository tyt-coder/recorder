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
export function category(name,emoji='') { return {version:2,id:id(),name:name.trim(),emoji:emoji.trim()} }
export const themes = {
  "Teal": "#086d70",
  "Blue": "#275da4",
  "Rose": "#a33862",
  "Lavender": "#7244a3",
  "Amber": "#8a560c",
  "Coral": "#a24430",
  "Forest": "#35683d",
  "Indigo": "#494d99"
}
const appearance = {theme:'Teal', totalsHidden:false}
export function initial() {
  return {version:3,categories:['Food & drink','Transport','Shopping','Bills','Other'].map(name=>category(name)),expenses:[],
    settings:{version:3,...appearance,currency:'MYR',enabled:['MYR','SGD'],created:Date.now(),lastExport:null}}
}
export function migrate(data) {
  if (data?.version === 2) {
    validateVersion(data,2)
    return validate({...data,version:3,settings:{...data.settings,...appearance,version:3}})
  }
  if (data?.version !== 1) return validate(data)
  validateVersion(data,1)
  const next=structuredClone(data)
  next.version=next.settings.version=2
  next.settings.enabled=[...new Set(['MYR','SGD',next.settings.currency,...next.expenses.map(e=>e.currency)])]
  for(const c of next.categories){c.version=2; c.emoji=''}
  for(const e of next.expenses){e.version=2; e.time=''}
  return migrate(next)
}
export const validate = data => validateVersion(data,3)
function validateVersion(data,version) {
  const validText = s => typeof s === 'string' && !!s.trim()
  const timestamp = n => Number.isSafeInteger(n) && n >= 0
  check(data?.version === version && Array.isArray(data.categories) && Array.isArray(data.expenses),'Unsupported backup format.')
  const s = data.settings
  check(s?.version === version && timestamp(s.created) && (s.lastExport === null || timestamp(s.lastExport)), 'Invalid settings.')
  if(version===3) check(Object.hasOwn(themes,s.theme) && typeof s.totalsHidden==='boolean','Invalid appearance settings.')
  const recordVersion=Math.min(version,2)
  digits(s.currency)
  if(version>=2) {
    check(Array.isArray(s.enabled) && s.enabled.includes(s.currency) && new Set(s.enabled).size===s.enabled.length,'Invalid enabled currencies.')
    s.enabled.forEach(digits)
  }
  const names = new Set(), cats = new Set(), ids = new Set()
  for (const c of data.categories) {
    check(c?.version === recordVersion && validText(c.id) && validText(c.name) && c.name === c.name.trim() && !cats.has(c.id) && !names.has(c.name.toLowerCase()),'Category names and IDs must be unique and nonempty.')
    if(version>=2) check(typeof c.emoji === "string" && c.emoji.length<=64,"Invalid category emoji.")
    names.add(c.name.toLowerCase()); cats.add(c.id)
  }
  for (const e of data.expenses) {
    check(e?.version === recordVersion && validText(e.id) && !ids.has(e.id) && validText(e.name) && typeof e.note === 'string' && cats.has(e.categoryId),'Invalid expense or category reference.')
    check(typeof e.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(e.date) && new Date(e.date+'T00:00:00Z').toJSON()?.slice(0,10) === e.date,'Invalid expense date.')
    check(Number.isSafeInteger(e.amount) && e.amount > 0,'Invalid expense amount.')
    if(version>=2) check(typeof e.time === "string" && (e.time === "" || /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(e.time)) && s.enabled.includes(e.currency),"Invalid expense time or currency.")
    digits(e.currency); ids.add(e.id)
  }
  return data
}
