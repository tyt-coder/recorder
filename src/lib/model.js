import {validateAccounts} from './accounts.js'
import {validateRecurring} from './recurring.js'
import {validateRates} from './rates.js'
export const currencies = Intl.supportedValuesOf('currency')
export const id = () => crypto.randomUUID()
export const localDate = (d = new Date()) => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
export function check(ok, message) { if (!ok) throw new Error(message) }
// Cached per currency: validation calls this for every record, and building a formatter each time is slow.
const supported=new Set(currencies), places=new Map()
export function digits(currency) {
  check(supported.has(currency), 'Choose a supported currency.')
  if(!places.has(currency)) places.set(currency,new Intl.NumberFormat('en', {style:'currency',currency}).resolvedOptions().maximumFractionDigits)
  return places.get(currency)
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
  "Native iOS Financial": "#0060C0",
  "Paper Ledger": "#3a3128",
  "Fuji": "#3573aa",
  "Sunset": "#b8432c"
}
const retiredThemes = new Set(['Rose','Lavender','Amber','Coral','Forest','Indigo','Gold Leaf','Ultramarine','Ember','Ivory & Cobalt','Clay','Blue','Graphite & Mint','Sage & Linen','Comic pop','Tangerine','Clear'])
const appearance = {theme:'Teal', totalsHidden:false}
export const paymentColors=['#126039','#064ca0','#89256f','#a84b00','#006e80','#ac2537','#696000']
// A payment type is for one currency (a MYR debit card) or, with currency null, any currency (a
// multi-currency card such as Wise). Version 2 added the currency.
export function paymentType(name,index,currency=null) {
  return {version:2,id:id(),name:name.trim(),color:paymentColors[index] ?? customPaymentColor(index),currency}
}
// Whether a payment type can pay in a currency.
export const paysIn=(type,currency)=>!type || type.currency===null || type.currency===currency
// White or dark text, whichever reads better on a payment type's colour (WCAG relative luminance).
export function inkOn(color) {
  const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
  return .2126*r+.7152*g+.0722*b>.2?'#17212b':'#ffffff'
}
function customPaymentColor(index) {
  const n=Math.imul(index+1,2654435761) >>> 0
  return '#'+[0,8,16].map(shift=>(48+((n>>>shift)&127)).toString(16).padStart(2,'0')).join('')
}
const defaultPayments=()=>['Cash','Debit card','Credit card','Bank transfer','E-wallet'].map((name,i)=>paymentType(name,i))
export function initial() {
  return {version:16,recurring:[],deposits:[],adjustments:[],accounts:[],goals:[],transfers:[],paymentTypes:defaultPayments(),categories:['Food & drink','Transport','Shopping','Bills','Other'].map(name=>category(name)),expenses:[],
    settings:{version:6,defaultPayment:null,lastBackup:null,...appearance,currency:'MYR',enabled:['MYR','SGD'],created:Date.now(),lastExport:null,rates:{base:'MYR',values:{}}}}
}
export function migrate(data) {
  if (retiredThemes.has(data?.settings?.theme)) {
    data = {...data,settings:{...data.settings,theme:appearance.theme}}
  }
  if (data?.version === 15) {
    validateVersion(data,15)
    // Payment types gain a currency: the one each was always used with, else any currency.
    const used=new Map()
    for(const e of data.expenses) if(e.paymentId) used.set(e.paymentId,(used.get(e.paymentId) ?? new Set()).add(e.currency))
    const currencyOf=p=>used.get(p.id)?.size===1?[...used.get(p.id)][0]:null
    return validate({...data,version:16,paymentTypes:data.paymentTypes.map(p=>({...p,version:2,currency:currencyOf(p)}))})
  }
  if (data?.version === 14) {
    validateVersion(data,14)
    // Exchange rates for showing amounts in one currency start empty, based on the default currency.
    return migrate({...data,version:15,settings:{...data.settings,version:6,rates:{base:data.settings.currency,values:{}}}})
  }
  if (data?.version === 13) {
    validateVersion(data,13)
    // Investment accounts choose how often to ask for a value update; 7 days was the fixed rule.
    return migrate({...data,version:14,accounts:data.accounts.map(a=>({...a,version:4,updateEvery:7}))})
  }
  if (data?.version === 12) {
    validateVersion(data,12)
    // Recurring items start empty.
    return migrate({...data,version:13,recurring:[]})
  }
  if (data?.version === 11) {
    validateVersion(data,11)
    // Money in, transfers and balance fixes gain a time like expenses; '' means unknown.
    const timed=(list,version)=>list.map(r=>({...r,version,time:''}))
    return migrate({...data,version:12,deposits:timed(data.deposits,2),transfers:timed(data.transfers,3),adjustments:timed(data.adjustments,2)})
  }
  if (data?.version === 10) {
    validateVersion(data,10)
    // Investment accounts can be grouped under a portfolio name; '' means no portfolio.
    return migrate({...data,version:11,accounts:data.accounts.map(a=>({...a,version:3,portfolio:''}))})
  }
  if (data?.version === 9) {
    validateVersion(data,9)
    // Transfers record the amount received, which differs from the amount sent across currencies.
    return migrate({...data,version:10,transfers:data.transfers.map(t=>({...t,version:2,received:t.amount}))})
  }
  if (data?.version === 8) {
    validateVersion(data,8)
    // Accounts gain a type and an archived flag. Accounts linked to a goal start as savings accounts.
    const goalAccounts=new Set(data.goals.map(g=>g.accountId))
    return migrate({...data,version:9,adjustments:[],
      accounts:data.accounts.map(a=>({...a,version:2,type:goalAccounts.has(a.id)?'savings':'bank',archived:false}))})
  }
  if (data?.version === 7) {
    validateVersion(data,7)
    return migrate({...data,version:8,deposits:[]})
  }
  if (data?.version === 6) {
    validateVersion(data,6)
    return migrate({...data,version:7,accounts:[],goals:[],transfers:[],expenses:data.expenses.map(e=>({...e,version:5,accountId:null}))})
  }
  if (data?.version === 5) {
    validateVersion(data,5)
    return migrate({...data,version:6,paymentTypes:defaultPayments().map(({currency,...p})=>({...p,version:1})),
      expenses:data.expenses.map(e=>({...e,version:4,paymentId:null})),
      settings:{...data.settings,version:5,defaultPayment:null}})
  }
  if (data?.version === 4) {
    validateVersion(data,4)
    return migrate({...data,version:5,settings:{...data.settings,version:4,lastBackup:'unknown'}})
  }
  if (data?.version === 3) {
    validateVersion(data,3)
    return migrate({...data,version:4,expenses:data.expenses.map(e=>({...e,version:3,claim:null}))})
  }
  if (data?.version === 2) {
    validateVersion(data,2)
    return migrate({...data,version:3,settings:{...data.settings,...appearance,version:3}})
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
export const validate = data => validateVersion(data,16)
function validateVersion(data,version) {
  const validText = s => typeof s === 'string' && !!s.trim()
  const timestamp = n => Number.isSafeInteger(n) && n >= 0
  check(data?.version === version && Array.isArray(data.categories) && Array.isArray(data.expenses),'Unsupported backup format.')
  const s = data.settings
  check(s?.version === (version>=15?6:version>=5?Math.min(5,version-1):Math.min(version,3)) && timestamp(s.created) && (s.lastExport === null || timestamp(s.lastExport)), 'Invalid settings.')
  if(version>=5) check(s.lastBackup===null || s.lastBackup==='unknown' || (timestamp(s.lastBackup) && s.lastBackup<=8640000000000000),'Invalid backup timestamp.')
  if(version>=15) validateRates(s)
  if(version>=3) check(Object.hasOwn(themes,s.theme) && typeof s.totalsHidden==='boolean','Invalid appearance settings.')
  const paymentIds=new Set()
  if(version>=6) {
    check(Array.isArray(data.paymentTypes),'Invalid payment types.')
    const labels=new Set(['unspecified'])
    for(const p of data.paymentTypes) {
      check(p?.version===(version>=16?2:1) && (version<16 || p.currency===null || s.enabled.includes(p.currency)) && validText(p.id) && !paymentIds.has(p.id) && validText(p.name) && p.name===p.name.trim() && !labels.has(p.name.toLowerCase()) && /^#[0-9a-f]{6}$/i.test(p.color),'Payment types need unique names and valid colors.')
      labels.add(p.name.toLowerCase()); paymentIds.add(p.id)
    }
    check(s.defaultPayment===null || paymentIds.has(s.defaultPayment),'Invalid default payment type.')
  }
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
    check(e?.version === (version>=7?5:version===6?4:version>=4?3:recordVersion) && validText(e.id) && !ids.has(e.id) && validText(e.name) && typeof e.note === 'string' && cats.has(e.categoryId),'Invalid expense or category reference.')
    check(typeof e.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(e.date) && new Date(e.date+'T00:00:00Z').toJSON()?.slice(0,10) === e.date,'Invalid expense date.')
    check(Number.isSafeInteger(e.amount) && e.amount > 0,'Invalid expense amount.')
    if(version>=2) check(typeof e.time === "string" && (e.time === "" || /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(e.time)) && s.enabled.includes(e.currency),"Invalid expense time or currency.")
    if(version>=4 && e.claim!==null) {
      const c=e.claim
      check(c && ['full','partial'].includes(c.mode) && Number.isSafeInteger(c.expected) && c.expected>0 && c.expected<=e.amount,'Claim must be within the purchase amount.')
      check(c.mode!=='full' || c.expected===e.amount,'Full claim must match the purchase.')
      check(c.received===null || (Number.isSafeInteger(c.received) && c.received>0 && c.received<=e.amount),'Received amount must be within the purchase amount.')
    }
    if(version>=6) check(e.paymentId===null || paymentIds.has(e.paymentId),"Invalid expense payment type.")
    digits(e.currency); ids.add(e.id)
  }
  if(version>=7) validateAccounts(data)
  if(version>=13) validateRecurring(data,probe=>validateVersion(probe,version))
  return data
}
