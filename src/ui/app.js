import {accountsScreen,kindSwitch,rateText} from './accounts.js'
import {conversionTarget,convertedPurchase,formatMoney} from '../lib/accounts.js'
import {releases} from './releases.js'
import {update} from '../db.js'
import {paysIn,amount,category,check,currencies,paymentType,paymentColors,themes,decimal,id,initial,localDate} from '../lib/model.js'
import {added,csv,importCSV,restore} from '../lib/files.js'
import {ruleFrom} from '../lib/recurring.js'
import {recurringUI} from './recurring.js'
import {byUse,activityEntries,activityTotals,currenciesInUse,inCurrency,groupActivity,groupExpenses,calendarMonth,lastThirtyDays,withinRange,compareRange,shiftMonth,amountSuggestions,currencyTotals,netExpense,spendingBreakdown} from '../lib/ledger.js'
import {deliver} from './share.js'
import {hapticsOn,setHaptics,tick} from './haptics.js'
import {glide} from './glide.js'
import {appearance,applyAppearance,followSystem,setAppearance} from './appearance.js'
import {enter,enterPage,largeTitle,sheet} from './motion.js'
import {keypad} from './keypad.js'
import {canConvert,convertedData,fromFrankfurter,isConverted,original,rebase,setRate} from '../lib/rates.js'
import {renderInsights} from './insights.js'
import {collapseFrom,expandFrom} from './disclosure.js'
import {calendarWeeks,change,periodStats,priorAmounts,shadeStep,sliceAt,spanOf,spendingSeries} from '../lib/analytics.js'
const $ = selector=>document.querySelector(selector)
const form=$('#expense'), f=form.elements
// The keypad types the amount, and the amount charged when paying from another currency.
const pad=keypad($('#expenseKeypad'),{tick})
pad.add(f.amount,()=>f.currency.value)
pad.add(f.charged,()=>conversionSource()?.currency ?? f.currency.value)
const editor=$('#editor')
let range=calendarMonth(localDate().slice(0,7))
let state, timer, editing
// The account of the expense being duplicated, kept on offer even if it is archived.
let copiedAccount=null
const categoryLabel = c => [c.emoji,c.name].filter(Boolean).join(' ')
// The tile icon for a category: its own emoji, else one that fits its name (display only; nothing is stored).
const fitting=[[/food|eat|meal|restaurant|lunch|dinner|breakfast/,'🍜'],[/coffee|cafe|tea|drink/,'☕'],[/grocer|market|supermarket/,'🛒'],[/transport|travel|taxi|grab|bus|train|fuel|petrol|car|parking|toll/,'🚗'],
  [/shop|cloth|dress|fashion/,'🛍️'],[/bill|utilit|electric|water|phone|internet/,'🧾'],[/rent|house|home|housing/,'🏠'],[/health|medic|doctor|pharm|clinic/,'💊'],[/fun|entertain|movie|game|music/,'🎬'],
  [/trip|holiday|vacation|flight|hotel/,'✈️'],[/school|study|educat|book|course/,'📚'],[/gift|donat|charity/,'🎁'],[/pet|dog|cat/,'🐾'],[/sport|gym|fitness/,'🏸'],[/beauty|skin|hair|salon/,'💄'],
  [/kid|child|baby/,'🧸'],[/insur/,'🛡️'],[/subscri|app|digital|software/,'📱'],[/work|office/,'💼'],[/other|misc/,'📦']]
const categoryIcon = c => c.emoji || fitting.find(([pattern])=>pattern.test(c.name.toLowerCase()))?.[1] || '🏷️'
function syncClaimFields() {
  const active=Boolean(f.claimMode.value), partial=f.claimMode.value==='partial'
  $('#expectedField').hidden=!partial
  f.expected.required=partial
  $('#receivedToggle').hidden=!active
  $('#receivedField').hidden=!active || !f.claimed.checked
  f.received.required=!$('#receivedField').hidden
  $('#claimPanel summary').textContent=active?'Claim details':'Add claim'
}
function loadClaim(e) {
  const c=e?.claim
  f.claimMode.value=c?.mode ?? ''
  f.expected.value=c?decimal(c.expected,e.currency):''
  f.claimed.checked=c?.received!=null
  f.received.value=f.claimed.checked?decimal(c.received,e.currency):''
  $('#claimPanel').open=Boolean(c)
  syncClaimFields()
}
f.claimMode.addEventListener('change',()=>{
  if(!f.claimMode.value) f.claimed.checked=false
  syncClaimFields()
})
f.claimed.addEventListener('change',()=>{
  if(f.claimed.checked && !f.received.value) f.received.value=f.claimMode.value==='full'?f.amount.value:f.expected.value
  syncClaimFields()
})
function readClaim(values,gross) {
  if(!values.claimMode) return null
  const expected=values.claimMode==='full'?gross:amount(values.expected.trim(),values.currency)
  const received=values.claimed?amount(values.received.trim(),values.currency):null
  check(expected<=gross && (received??0)<=gross,'Claim amounts cannot exceed the purchase amount.')
  return {mode:values.claimMode,expected,received}
}
const pendingFilter=$('#pendingFilter')
on(pendingFilter,'click',()=>{
  $('#filterScope').value='all'
  const pressed=pendingFilter.getAttribute('aria-pressed')!=='true'
  pendingFilter.setAttribute('aria-pressed',String(pressed))
  if(pressed && !['all','expense'].includes(activeKind())) setKind('all')
  renderRecords()
})
const activeKind=()=>$('#typeFilter [aria-pressed=true]').dataset.kind
function setKind(kind) {
  for(const button of $('#typeFilter').querySelectorAll('button')) button.setAttribute('aria-pressed',String(button.dataset.kind===kind))
  glide($('#typeFilter'))
}
for(const button of $('#typeFilter').querySelectorAll('button')) on(button,'click',()=>{
  setKind(button.dataset.kind)
  if(!['all','expense'].includes(button.dataset.kind)) pendingFilter.setAttribute('aria-pressed','false')
  renderRecords()
})
function addExpense() {resetEntry(); editor.showModal()}
const accountScreen=accountsScreen(()=>state,change=>save(change),{tick,addExpense,editExpense:e=>editExpense(e),currency:()=>viewCurrency,view:()=>ledgerView ?? state})
// The currency in the title bar: All ('') shows every currency side by side; one code narrows
// Ledger, Analytics and Accounts to it. Offered with two or more currencies in use, on every page
// but Settings, and remembered on this device.
const viewCurrencyKey='recorder-view-currency'
let viewCurrency=localStorage.getItem(viewCurrencyKey) ?? ''
function renderViewCurrency() {
  const codes=currenciesInUse(state), select=$('#viewCurrency'), toggle=$('#convertToggle')
  if(!codes.includes(viewCurrency)) viewCurrency=''
  select.replaceChildren(new Option('All',''),...codes.map(c=>new Option(c,c))); select.value=viewCurrency
  select.hidden=codes.length<2 || !$('#settings').hidden
  toggle.hidden=select.hidden || !viewCurrency
  toggle.setAttribute('aria-pressed',String(converting()))
  toggle.setAttribute('aria-label',converting()?'Show each currency on its own':'Show every currency in '+viewCurrency)
  renderConvertNote()
}
// The ≈ button beside the currency: on, every amount that has a rate is shown in that currency.
// Display only; remembered on this device.
const convertKey='recorder-convert'
let convertOn=localStorage.getItem(convertKey)==='on'
const converting=()=>convertOn && !!viewCurrency
// What the pages show: the ledger itself, or a copy with amounts converted. Edits always go
// through original(), so a converted copy is never saved.
let ledgerView=null
function refreshView() {ledgerView=converting()?convertedData(state,viewCurrency):state}
// Under the title bar while converting: which rates are used, and what is left out.
function renderConvertNote() {
  const note=$('#convertNote'), onSettings=!$('#settings').hidden
  note.hidden=!converting() || onSettings
  if(note.hidden) return
  const rates=state.settings.rates, missing=currenciesInUse(state).filter(c=>!canConvert(rates,c,viewCurrency))
  const dates=[...new Set(Object.values(rates.values).map(v=>v.date))].sort()
  const day=d=>rateDate.format(new Date(d+'T00:00:00Z'))
  const when=dates.length?' Rates from '+(dates.length>1?day(dates[0])+' to '+day(dates.at(-1)):day(dates[0]))+'.':''
  $('#convertText').textContent='≈ Shown in '+viewCurrency+'.'+when+(missing.length?' No rate for '+missing.join(', ')+', so '+(missing.length>1?'they are':'it is')+' left out.':'')
}
on($('#convertToggle'),'click',()=>{
  tick(); convertOn=!converting(); localStorage.setItem(convertKey,convertOn?'on':'off')
  renderViewCurrency(); renderRecords(); accountScreen.render()
  const page=document.querySelector('main > section:not([hidden])')
  if(page) enterPage(page)
})
on($('#convertRates'),'click',()=>{renderRates(); $('#settingsCurrencies').showModal()})
$('#viewCurrency').addEventListener('change',event=>{
  tick(); viewCurrency=event.target.value; localStorage.setItem(viewCurrencyKey,viewCurrency)
  renderViewCurrency(); renderRecords(); accountScreen.render()
  const page=document.querySelector('main > section:not([hidden])')
  if(page) enterPage(page)
})
const recurring=recurringUI(()=>state,change=>save(change),message=>notice(message),tick)
// Paid with lists the payment types for the expense's currency and the any-currency ones; an edited
// expense keeps its own even if it no longer fits.
function paymentOptions(preferred=f.payment.value) {
  const currency=f.currency.value
  const fits=byUse(state.paymentTypes.filter(p=>paysIn(p,currency) || p.id===editing?.paymentId),
    state.expenses.filter(e=>e.currency===currency).map(e=>e.paymentId))
  f.payment.replaceChildren(new Option('Unspecified',''),...fits.map(p=>new Option(p.name,p.id)))
  f.payment.value=fits.some(p=>p.id===preferred)?preferred:''
}
// Add expense remembers, on this device, the last currency and, for each currency, the payment type
// and account last used with it, until they are changed.
const lastEntryKey='recorder-last-entry'
function lastEntry() {try {return JSON.parse(localStorage.getItem(lastEntryKey)) ?? {}} catch {return {}}}
function rememberEntry(currency,payment,account) {
  const last=lastEntry()
  try {localStorage.setItem(lastEntryKey,JSON.stringify({currency,by:{...last.by,[currency]:{payment,account}}}))} catch {}
}
// The payment type and account for a new expense in the form's currency: what was last used with
// that currency, else the current choice if it fits, else the defaults.
function rememberedChoices() {
  const currency=f.currency.value, last=lastEntry().by?.[currency]
  const fits=id=>state.paymentTypes.some(p=>p.id===id && paysIn(p,currency))
  const payment=last && (last.payment==='' || fits(last.payment))?last.payment:[f.payment.value,state.settings.defaultPayment].find(id=>id && fits(id)) ?? ''
  paymentOptions(payment)
  accountOptions(last && typeof last.account==='string'?last.account:paymentAccount() ?? '')
}
// Accounts an expense can be paid from: open ones that are not investments.
const spendable=a=>!a.archived && a.type!=='investment'
function accountOptions(preferred=f.account.value) {
  // Most used first: expenses paid from an account and transfers out of it.
  const sorted=byUse(state.accounts,[...state.expenses.map(e=>e.accountId),...state.transfers.map(t=>t.from)])
  // Investment and archived accounts are not offered, except the one an edited or copied expense uses.
  const accounts=sorted.filter(a=>a.currency===f.currency.value && (spendable(a) || a.id===editing?.accountId || a.id===copiedAccount))
  // A new expense can also be paid from an account in another currency (see showConversion).
  const others=editing?[]:sorted.filter(a=>spendable(a) && a.currency!==f.currency.value)
  $('#expenseAccountField').hidden=!accounts.length && !state.accounts.some(spendable)
  const group=node('optgroup'); group.label='Pay from another currency'
  group.append(...others.map(a=>new Option(a.name+' · '+a.currency,a.id)))
  f.account.replaceChildren(new Option('Untracked',''),...accounts.map(a=>new Option(a.name,a.id)),...(others.length?[group]:[]))
  f.account.value=[...accounts,...others].some(a=>a.id===preferred)?preferred:''
  showConversion()
}
function paymentAccount() {
  const linked=state.accounts.filter(a=>spendable(a) && a.paymentIds.includes(f.payment.value))
  return (linked.find(a=>a.currency===f.currency.value) ?? (editing?null:linked[0]))?.id
}
// Paying from an account in another currency: the amount charged to it, the account the money is
// converted into (in the expense's currency), and the rate the two amounts make. Saving makes a
// transfer into that account and the expense from it.
function conversionSource() {
  const from=state.accounts.find(a=>a.id===f.account.value)
  return from && from.currency!==f.currency.value?from:null
}
function showConversion() {
  const from=conversionSource(), box=$('#convertPay')
  box.hidden=!from; f.repeat.disabled=!!from
  if(!from) return
  if(f.repeat.value) f.repeat.value=''
  $('#convertFromName').textContent=from.name; $('#convertFromCode').textContent=from.currency
  const into=state.accounts.filter(a=>spendable(a) && a.currency===f.currency.value)
  const chosen=into.some(a=>a.id===f.through.value)?f.through.value:conversionTarget(state,from.id,f.currency.value)
  f.through.replaceChildren(...into.map(a=>new Option(a.name,a.id))); f.through.value=chosen ?? ''
  f.through.disabled=!into.length
  conversionRate()
}
function conversionRate() {
  const from=conversionSource()
  if(!from) return
  const into=f.through.options.length
  let text=into?'':'Add a '+f.currency.value+' account to convert into.'
  try {
    const paid=amount(f.amount.value.trim(),f.currency.value), charged=amount(f.charged.value.trim(),from.currency)
    if(into && paid>0 && charged>0) text=rateText(charged,from.currency,paid,f.currency.value)
  } catch {}
  $('#convertRate').textContent=text || 'Enter both amounts to see the rate.'
}
f.account.addEventListener('change',showConversion)
f.through.addEventListener('change',conversionRate)
for(const field of [f.amount,f.charged]) field.addEventListener('input',conversionRate)
f.currency.addEventListener('change',()=>{
  pad.refresh()
  if(editing) {paymentOptions(); accountOptions(paymentAccount() ?? f.account.value)} else rememberedChoices()
})
f.payment.addEventListener('change',()=>accountOptions(paymentAccount() ?? f.account.value))
function resetEntry() {
  editing=null; copiedAccount=null
  form.reset()
  loadClaim(null)
  $('#suggestions').replaceChildren()
  const now=new Date()
  f.date.value=localDate(now)
  f.time.value=[now.getHours(),now.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':')
  const lastCurrency=lastEntry().currency
  f.currency.value=state.settings.enabled.includes(lastCurrency)?lastCurrency:state.settings.currency
  rememberedChoices()
  pad.showRecord(true); pad.focus(f.amount); pad.refresh()
  $('#deleteInEditor').hidden=true
  $('#editorTitle').textContent='Add expense'
  $('#repeatField').hidden=false
  kindSwitch($('#editorKinds'),state,'expense',kind=>editor.switchTo($('#accountDialog'),()=>accountScreen.open(kind+'s')))
  form.querySelector('details').open=false
  showCategoryField()
}
function editExpense(e) {
  e=original(e); editing=e
  loadClaim(e)
  $('#suggestions').replaceChildren()
  f.purpose.value=e.name; f.amount.value=decimal(e.amount,e.currency)
  f.currency.value=e.currency; f.category.value=e.categoryId
  paymentOptions(e.paymentId ?? '')
  accountOptions(e.accountId)
  f.date.value=e.date; f.time.value=e.time; f.note.value=e.note
  showCategoryField()
  form.querySelector('details').open=Boolean(e.note)
  pad.showRecord(false); pad.focus(f.amount); pad.refresh()
  $('#deleteInEditor').hidden=false
  $('#editorTitle').textContent='Edit expense'
  $('#repeatField').hidden=true
  $('#editorKinds').hidden=true
  editor.showModal()
}
on($('#addRecord'),'click',()=>{
  if(!state) return
  tick()
  const kind=activeKind()
  resetEntry()
  // Follow the Ledger filter: Money in and Transfers open their own form when it can be used.
  const choice=$('#editorKinds').hidden?null:$('#editorKinds').querySelector('[data-kind="'+kind+'"]')
  if(kind!=='expense' && choice && !choice.disabled) accountScreen.open(kind+'s')
  else editor.showModal()
})
// Sheets slide up and down and can be dragged down to close (see motion.js).
for(const dialog of document.querySelectorAll('.sheet')) sheet(dialog)
on($('#cancelEdit'),'click',()=>editor.close())
on($('#deleteInEditor'),'click',()=>deleteRecord(editing))
// Status messages show in the top open sheet, and return to the page when it closes.
for(const sheet of document.querySelectorAll('dialog')) sheet.addEventListener('close',()=>{
  if(sheet.contains($('#status'))) document.querySelector('main').append($('#status'))
})
editor.addEventListener('close',()=>{
  if(!document.activeElement || document.activeElement===document.body) $('#addRecord').focus()
})
function notice(message) {
  const parent=[...document.querySelectorAll('dialog[open]')].pop() ?? document.querySelector('main')
  parent.append($('#status'))
  $('#status').textContent=message
  clearTimeout(timer); timer=setTimeout(()=>$('#status').textContent='',6500)
}
function on(el,event,fn) {
  el.addEventListener(event,async e=>{
    e.preventDefault()
    try {await fn(e)} catch(error){notice(error.message)}
  })
}
function node(tag,text) {
  const el=document.createElement(tag)
  if(text !== undefined) el.textContent=text
  return el
}
function renderChips() {
  const selected=form.querySelector('[name=category]:checked')?.value
  // Tiles: the emoji large, the name small beneath; the last tile adds a category.
  const choices=state.categories.map(c=>[c.id,categoryIcon(c),c.name])
  choices.push(['+','＋','New'])
  const active=choices.some(([id])=>id===selected)?selected:choices[0][0]
  $('#categoryChips').replaceChildren(...choices.map(([id,emoji,name])=>{
    const chip=node('label'), input=node('input'), tile=node('span'), icon=node('b',emoji)
    input.type='radio'; input.name='category'; input.value=id
    input.defaultChecked=id===choices[0][0]; input.checked=id===active
    icon.setAttribute('aria-hidden','true'); tile.append(icon,node('small',name))
    chip.append(input,tile)
    return chip
  }))
  showCategoryField()
}
$('#categoryChips').addEventListener('change',showCategoryField)
// Suggestions follow the amount: past expenses of this amount (or within 10%) in the same currency,
// those in the chosen category first. A tap fills the name, category, payment type and account.
function suggestByAmount() {
  const box=$('#suggestions')
  let value=0
  try {value=amount(f.amount.value.trim(),f.currency.value)} catch {}
  const choices=editing || !value?[]:amountSuggestions(state.expenses,value,f.currency.value,f.category.value)
  box.replaceChildren(...choices.map(choice=>{
    const c=state.categories.find(item=>item.id===choice.categoryId)
    const payment=state.paymentTypes.find(type=>type.id===choice.paymentId)
    const button=node('button')
    button.type='button'
    button.append(node('span',(c?categoryIcon(c)+' ':'')+choice.name))
    const details=[choice.amount!==value && decimal(choice.amount,f.currency.value),payment?.name].filter(Boolean).join(' · ')
    if(details) button.append(node('span',details))
    on(button,'click',()=>{
      f.purpose.value=choice.name
      if(c) f.category.value=c.id
      showCategoryField()
      paymentOptions(payment && paysIn(payment,f.currency.value)?payment.id:f.payment.value)
      accountOptions(choice.accountId ?? paymentAccount() ?? f.account.value)
      box.replaceChildren()
    })
    return button
  }))
}
// Typing the name brings up the iPhone keyboard over the keypad, which stays where it is (it shows
// through the keyboard's glass). The chips and amount box glide up with the keyboard to sit just
// above it, moved with a transform on the GPU, starting the moment you tap and using the keyboard
// height measured last time (kept on this device).
// iPhone scrolls the whole view to a focused field the keyboard would cover, which would jolt the
// sheet mid-glide. So a tap types into a hidden field near the top of the sheet (nothing to scroll
// to), for the whole time the keyboard is up: focus never moves between fields, so the keyboard never
// reloads. The name box shows what is typed, with a drawn caret where the hidden field's caret is;
// the hidden field's own caret is transparent.
const viewport=window.visualViewport
const keyboardKey='recorder-keyboard-height'
const typist=f.purpose.cloneNode()
typist.removeAttribute('name'); typist.removeAttribute('id'); typist.className='name-typist'
typist.tabIndex=-1; typist.setAttribute('aria-hidden','true')
// The field lives in a zero-height box that clips it away: iPhone draws no highlight for a field it
// can't see, and the field stays near the top of the sheet, far from the keyboard, so iPhone never
// scrolls the sheet up to keep it in view while the space bar drags the caret.
const typistClip=node('div'); typistClip.className='name-typist-clip'; typistClip.setAttribute('aria-hidden','true')
typistClip.append(typist); editor.append(typistClip)
const nameCaret=node('span'); nameCaret.className='name-caret'; nameCaret.setAttribute('aria-hidden','true')
form.querySelector('.amount-card').append(nameCaret)
let naming=false
function keyboardHeight() {
  const seen=viewport?Math.round(innerHeight-viewport.height-viewport.offsetTop):0
  if(seen>120) {try {localStorage.setItem(keyboardKey,String(seen))} catch {}; return seen}
  return Number(localStorage.getItem(keyboardKey)) || Math.round(screen.height*0.4)
}
function lift(on) {
  let by=0
  if(on) {
    // Where the box's bottom sits at rest, whatever part of a glide it is in now.
    const card=form.querySelector('.amount-card'), shift=new DOMMatrix(getComputedStyle(card).transform).m42
    const bottom=card.getBoundingClientRect().bottom-shift-(viewport?.offsetTop ?? 0)
    by=Math.max(0,Math.round(bottom-(innerHeight-keyboardHeight()-8)))
  }
  form.style.setProperty('--lift',by+'px')
}
const measure=document.createElement('canvas').getContext('2d')
function placeCaret() {
  const box=f.purpose, style=getComputedStyle(box)
  measure.font=style.font
  const upTo=box.value.slice(0,typist.selectionStart ?? box.value.length)
  // The hidden field has the name box's width and font, so its scroll is the box's scroll.
  box.scrollLeft=typist.scrollLeft
  const left=parseFloat(style.paddingLeft)+measure.measureText(upTo).width-box.scrollLeft
  const card=form.querySelector('.amount-card')
  nameCaret.style.left=Math.round(box.offsetLeft+Math.min(left,box.clientWidth-2))+'px'
  nameCaret.style.top=Math.round(box.offsetTop+(box.offsetHeight-20)/2)+'px'
  // Restart the blink after each keystroke, as a real caret does.
  nameCaret.classList.remove('on'); void nameCaret.offsetWidth; nameCaret.classList.add('on')
}
// Holding the space bar moves the caret through the hidden field's own layout, so it gets the name
// box's width, padding and font; a 1px field gave the caret nowhere to go.
function fitTypist() {
  const box=f.purpose, style=getComputedStyle(box)
  typist.style.width=box.offsetWidth+'px'
  typist.style.left=Math.round(box.getBoundingClientRect().left-editor.getBoundingClientRect().left-editor.clientLeft)+'px'
  for(const key of ['boxSizing','paddingLeft','paddingRight','borderLeftWidth','borderRightWidth','font','letterSpacing']) typist.style[key]=style[key]
  typist.style.borderStyle='solid'; typist.style.borderColor='transparent'
}
// Test mode: open the app with ?name=native (stays on in this browser; ?name=hidden turns it off) to
// type straight into the visible name box. WebKit treats a fully transparent field as hidden and turns
// off iPhone's caret and selection display for it, so only a visible field gets the space-bar caret
// drag and its highlight in the right place. focus({preventScroll}) keeps iPhone from scrolling to it.
const nameModeKey='recorder-name-typing'
try {
  const asked=new URLSearchParams(location.search).get('name')
  if(asked==='native') localStorage.setItem(nameModeKey,'native')
  else if(asked==='hidden') localStorage.removeItem(nameModeKey)
} catch {}
const nativeName=(()=>{try {return localStorage.getItem(nameModeKey)==='native'} catch {return false}})()
f.purpose.addEventListener('touchend',e=>{
  // Once the box has focus, a tap places the caret the usual way.
  if(nativeName && document.activeElement===f.purpose) return
  e.preventDefault()
  if(nativeName) {
    f.purpose.focus({preventScroll:true})
    const end=f.purpose.value.length; f.purpose.setSelectionRange(end,end)
    return
  }
  if(document.activeElement===typist) return
  fitTypist()
  typist.value=f.purpose.value
  typist.focus({preventScroll:true})
  const end=typist.value.length; typist.setSelectionRange(end,end)
})
typist.addEventListener('focus',()=>{naming=true; lift(true); placeCaret()})
typist.addEventListener('input',()=>{f.purpose.value=typist.value; placeCaret()})
document.addEventListener('selectionchange',()=>{if(document.activeElement===typist) placeCaret()})
typist.addEventListener('blur',()=>{naming=false; nameCaret.classList.remove('on'); lift(false)})
// Typing with a hardware keyboard or a mouse uses the name box itself.
f.purpose.addEventListener('focus',()=>{if(!naming) {naming=true; lift(true)}})
f.purpose.addEventListener('blur',()=>{naming=false; lift(false)})
// Return closes the keyboard and brings back the keypad; Done on the keypad saves.
for(const field of [f.purpose,typist]) field.addEventListener('keydown',e=>{if(e.key==='Enter') {e.preventDefault(); field.blur()}})
// When the real keyboard height is known, a small correction finishes the glide.
viewport?.addEventListener('resize',()=>{if(naming) lift(true)})
f.amount.addEventListener('input',suggestByAmount)
f.currency.addEventListener('change',suggestByAmount)
$('#categoryChips').addEventListener('change',suggestByAmount)
function showCategoryField() {
  $('#inlineCat').hidden=f.category.value !== '+'
  f.newCategory.required=!$('#inlineCat').hidden
}
// Swatches show each theme's look; two-tone themes show their surface and highlight, not the accent alone.
const swatches={
  'Paper Ledger':'linear-gradient(135deg,#f4efe4 50%,#4a3f33 50%)',
  'Fuji':'url(scenes/fuji-day.svg) center 30%/cover,#c9d6e3',
  'Sunset':'url(scenes/sunset-day.svg) 62% 50%/cover,#f0ad98'
}
for(const [name,color] of Object.entries(themes)) {
  const label=name==='Teal'?'OG-'+name:name
  const button=node('button',label)
  button.dataset.themeKey=name
  button.style.setProperty('--swatch',swatches[name] ?? color)
  on(button,'click',()=>save(data=>{data.settings.theme=name}))
  $('#themes').append(button)
}
// One eye in the top bar, in the same place on every page that shows amounts.
on($('#toggleHidden'),'click',()=>save(data=>{data.settings.totalsHidden=!data.settings.totalsHidden}))
const releaseDate=new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'})
const formatRelease=([version,date])=>'Version '+version+' · '+(date?releaseDate.format(new Date(date+'T00:00:00Z')):'Date unknown')
$('#releaseStamp').textContent=formatRelease(releases[0])
for(const release of releases) {
  const item=node('li')
  item.append(node('span',formatRelease(release)),node('small',release[2]))
  $('#versionHistory ul').append(item)
}
$('#paymentColors').replaceChildren(...paymentColors.map(color=>new Option(color,color)))
let paymentsById=new Map()
function renderPayments() {
  paymentsById=new Map(state.paymentTypes.map(p=>[p.id,p]))
  paymentOptions()
  $('#defaultPayment').replaceChildren(new Option('Unspecified',''),...state.paymentTypes.map(p=>new Option(p.name,p.id)))
  $('#defaultPayment').value=state.settings.defaultPayment ?? ''
  const added=$('#addPayment').elements.currency, keep=added.value
  added.replaceChildren(...paymentCurrencies(null).options); added.value=keep
  $('#paymentTypes').replaceChildren(...state.paymentTypes.map(p=>{
    const dot=node('span'); dot.className='row-dot'; dot.style.setProperty('--dot',p.color)
    const isDefault=state.settings.defaultPayment===p.id
    const {row,form,buttons}=editRow(dot,p.name,[p.currency ?? 'Any currency',isDefault?'Default':''].filter(Boolean).join(' · '))
    const input=node('input'), color=node('input'), apply=node('button','Save'), nameLabel=node('label','Name'), colorLabel=node('label','Colour')
    const currency=paymentCurrencies(p.currency), currencyLabel=node('label','Currency')
    apply.className='primary'
    color.type='color'; color.value=p.color; color.setAttribute('list','paymentColors')
    input.value=p.name; input.required=true; input.autocomplete='off'
    nameLabel.append(input); colorLabel.append(color); currencyLabel.append(currency); currencyLabel.className='payment-currency'
    const fields=node('div'); fields.className='category-fields'; fields.append(nameLabel,colorLabel,currencyLabel)
    on(form,'submit',async event=>{
      event.preventDefault()
      const name=input.value.trim(), chosen=color.value, code=currency.value || null
      if(name===p.name && chosen===p.color && code===p.currency) {row.open=false; return}
      tick()
      if(!confirm('Save changes to '+p.name+'?')) return
      await save(data=>{const item=data.paymentTypes.find(type=>type.id===p.id)
        check(item,'Payment type no longer exists.'); item.name=name; item.color=chosen; item.currency=code})
    })
    buttons.append(node('span'),apply); form.prepend(fields); return row
  }))
}
// A payment type is for one currency, or for any (a multi-currency card such as Wise).
function paymentCurrencies(value) {
  const select=node('select')
  select.replaceChildren(new Option('Any currency',''),...state.settings.enabled.map(c=>new Option(c,c)))
  select.value=value ?? ''
  return select
}
on($('#addPayment'),'submit',async e=>{
  const {name:input,currency}=e.target.elements
  tick()
  await save(data=>{data.paymentTypes.push(paymentType(input.value,data.paymentTypes.length,currency.value || null))})
  input.value=''
})
on($('#defaultPayment'),'change',async e=>{
  const selected=e.target.value || null
  if(!confirm('Change the default payment type for new expenses?')) {renderPayments();return}
  await save(data=>{data.settings.defaultPayment=selected})
})
function syncThemeColor() {
  const root=document.documentElement
  // The colour the page root is painted with: each theme's --top-bar, the colour of its title bar.
  const [r,g,b]=(getComputedStyle(root).backgroundColor.match(/\d+(\.\d+)?/g) ?? [255,255,255]).map(Number)
  document.querySelector('meta[name=theme-color]').content='#'+[r,g,b].map(n=>Math.round(n).toString(16).padStart(2,'0')).join('')
  // Kept on this device so index.html can apply the theme before the first frame: iOS picks the
  // status bar colour as the app opens, before the ledger has loaded.
  try {localStorage.setItem('recorder-theme',root.dataset.theme)} catch {}
}
// Light or dark (Settings › Appearance). Changing it re-reads every colour that depends on it.
applyAppearance()
function renderAppearance() {
  for(const button of $('#appearanceMode').children) if(button.dataset.mode) button.setAttribute('aria-pressed',String(button.dataset.mode===appearance()))
  glide($('#appearanceMode'))
  // OG-Teal has one look; the other themes have a dark version.
  const both=['Native iOS Financial','Paper Ledger','Fuji','Sunset'].includes(state?.settings.theme)
  $('#appearanceHelp').textContent=both?'Automatic follows your iPhone. Saved on this device.':'This theme has one look; the choice applies to themes with a dark version. Saved on this device.'
}
function appearanceChanged() {syncThemeColor(); renderAppearance(); if(state) {renderRecords(); glide($('.bottom-nav')); glide($('#typeFilter'))}}
for(const button of $('#appearanceMode').children) if(button.dataset.mode) on(button,'click',()=>{tick(); setAppearance(button.dataset.mode,appearanceChanged)})
followSystem(appearanceChanged)
// Each theme beyond OG-Teal has its own stylesheet in themes/, loaded only while it is in
// use (index.html adds it before the first frame). Switching loads the new sheet first, then changes
// the look and drops the old sheet, so nothing shows half-styled. Keep this list in step with index.html.
const themeSheets=new Set(['Native iOS Financial','Paper Ledger','Fuji','Sunset'])
const themeSheet=name=>themeSheets.has(name)?'./themes/'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.css':null
let themeWanted=null
function useTheme(name,applied) {
  const root=document.documentElement, href=themeSheet(name), current=document.querySelector('link[data-theme-style]')
  themeWanted=name
  if(root.dataset.theme===name && (current?.getAttribute('href') ?? null)===href) return applied()
  let next=null
  const apply=()=>{
    if(themeWanted!==name) {next?.remove(); return}
    for(const link of document.querySelectorAll('link[data-theme-style]')) if(link!==next) link.remove()
    root.dataset.theme=name; applied()
  }
  if(!href) return apply()
  next=Object.assign(document.createElement('link'),{rel:'stylesheet',href})
  next.setAttribute('data-theme-style','')
  next.addEventListener('load',apply); next.addEventListener('error',apply)
  document.head.append(next)
}
function themeApplied() {
  syncThemeColor()
  // Themes with a light and a dark version take their accent from CSS, which switches with the iPhone's appearance.
  const cssAccent={'Native iOS Financial':'var(--accent-primary)','Paper Ledger':'var(--paper-accent)','Fuji':'var(--theme-accent)','Sunset':'var(--theme-accent)'}
  document.documentElement.style.setProperty('--accent',cssAccent[state.settings.theme] ?? themes[state.settings.theme])
  glide($('.bottom-nav')); glide($('#typeFilter')); renderAppearance()
}
function render() {
  useTheme(state.settings.theme,themeApplied)
  for(const button of $('#themes').children) button.setAttribute('aria-pressed',String(button.dataset.themeKey===state.settings.theme))
  renderAppearance()
  const hidden=state.settings.totalsHidden
  $('#toggleHidden').setAttribute('aria-label',hidden?'Show amounts':'Hide amounts')
  $('#toggleHidden').classList.toggle('masked',hidden)
  renderChips()
  renderPayments()
  renderViewCurrency(); refreshView()
  renderRates()
  const enabled=state.settings.enabled, current=f.currency.value
  for(const select of [f.currency,$('#defaultCurrency')]) select.replaceChildren(...enabled.map(c=>new Option(c,c)))
  f.currency.value=enabled.includes(current)?current:state.settings.currency
  accountOptions()
  accountScreen.render()
  $('#defaultCurrency').value=state.settings.currency
  const available=currencies.filter(c=>!enabled.includes(c))
  const picker=$('#enableCurrency').elements.code, pending=picker.value
  picker.replaceChildren(...available.map(c=>new Option(c,c)))
  if(available.includes(pending)) picker.value=pending
  $('#enableCurrency').hidden=!available.length
  const lastBackup=state.settings.lastBackup
  $('#lastBackup').textContent=lastBackup==='unknown'?'Unknown — no JSON backup recorded by this version':lastBackup===null?'No backup yet':new Date(lastBackup).toLocaleString()
  $('#reminder').hidden=Date.now()-(typeof lastBackup==='number'?lastBackup:state.settings.created)<7*86400000
  renderSettingsSummary()
  recurring.renderDue(); recurring.renderList()
  // Re-read the highlights' colours, which follow the theme.
  glide($('.bottom-nav')); glide($('#typeFilter'))
  renderRecords()
  $('#categories').replaceChildren(...state.categories.map(categoryRow))
}
const monthFormat=new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric',timeZone:'UTC'})
const openGroups=new Map()
const weekdayFormat=new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'UTC'})
const dayLabel=(date,includeYear)=>{
  const [year,month,day]=date.split('-')
  return Number(month)+'/'+Number(day)+(includeYear?'/'+year:'')+' '+weekdayFormat.format(new Date(date+'T00:00:00Z'))
}
const byCode=totals=>[...totals].sort(([a],[b])=>a.localeCompare(b))
function groupHeader(tag,label,entries) {
  const header=node(tag), heading=node('span'), amounts=node('span')
  const expensesOnly=entries.every(entry=>entry.kind==='expense'), n=entries.length
  heading.append(node('span',label),node('small',n+(expensesOnly?(n===1?' expense':' expenses'):(n===1?' entry':' entries'))))
  amounts.className='day-amounts'
  // A total that includes a converted amount is marked ≈, like the rows.
  const about=kind=>entries.some(entry=>entry.kind===kind && isConverted(entry.record))?'≈ ':''
  for(const [code,total] of byCode(activityTotals(entries,'expense')))
    amounts.append(node('b',about('expense')+code+' '+decimal(total,code)))
  for(const [code,total] of byCode(activityTotals(entries,'deposit')))
    amounts.append(node('b',about('deposit')+'+'+code+' '+decimal(total,code)))
  if(entries.every(entry=>entry.kind==='transfer')) for(const [code,total] of byCode(activityTotals(entries,'transfer')))
    amounts.append(node('b',about('transfer')+code+' '+decimal(total,code)))
  header.append(heading,amounts)
  return header
}
function ledgerGroup(groupId,label,entries,names,searching,fullGroup,showDate) {
  const details=node('details')
  details.className='day-group'
  details.open=searching || (openGroups.get(groupId) ?? true)
  const summary=groupHeader('summary',label,fullGroup)
  const list=node('div'); list.className='day-records'
  details.append(summary,list)
  for(const entry of entries) list.append(entry.kind==='expense'?expenseRow(entry.record,names.get(entry.record.categoryId),showDate):movementRow(entry,showDate))
  details.addEventListener('toggle',()=>{if(!searching && details.isConnected) openGroups.set(groupId,details.open)})
  return details
}
function renderRecords() {
  if(!state) return
  const view=$('#viewBy').value, query=$('#search').value
  refreshView()
  const records=ledgerView.expenses.filter(e=>withinRange(e.date,range)), totals=currencyTotals(records)
  const calendar=range.kind==='month'
  const label=calendar?monthFormat.format(new Date(range.start+'T00:00:00Z')):range.start+' – '+range.end
  $('#monthLabel').textContent=label
  for(const id of ['#prevMonth','#nextMonth','#analyticsPrev','#analyticsNext']) $(id).hidden=!calendar
  $('#prevMonth').disabled=range.start==='0000-01-01'
  $('#nextMonth').disabled=range.end==='9999-12-31'
  $('#analytics').style.minHeight=''
  refreshAnalytics()
  const pending=ledgerView.expenses.filter(e=>e.claim?.received===null && inCurrency(e,viewCurrency))
  const pendingOnly=pendingFilter.getAttribute('aria-pressed')==='true'
  pendingFilter.hidden=!pending.length && !pendingOnly
  pendingFilter.textContent='Pending claims ('+pending.length+')'
  const searching=Boolean(query.trim())
  const filtering=searching || pendingOnly
  $('#scopeLabel').hidden=!filtering
  if(!filtering) $('#filterScope').value='all'
  $('#filterScope').options[1].textContent=label
  $('#typeFilter').hidden=!ledgerView.accounts.length && !ledgerView.deposits.length
  if($('#typeFilter').hidden) setKind('all')
  const kind=activeKind(), totalKind=kind==='all'?'expense':kind
  const entries=activityEntries(ledgerView).filter(entry=>(kind==='all' || entry.kind===kind) && inCurrency(entry,viewCurrency))
  const inRange=entries.filter(entry=>withinRange(entry.date,range))
  const source=filtering && $('#filterScope').value==='all'?entries:inRange
  const visible=pendingOnly?source.filter(entry=>entry.kind==='expense' && entry.record.claim?.received===null):source
  const groups=groupActivity(visible,view,query)
  // While searching or showing pending claims, the total covers exactly the listed matches,
  // over all months when that scope is chosen, so the card and the list always agree.
  const matches=groups.flatMap(group=>group.entries)
  const shown=activityTotals(filtering?matches:inRange,totalKind)
  // With one currency in the title bar, the card shows that currency's total only.
  if(viewCurrency) for(const code of shown.keys()) if(code!==viewCurrency) shown.delete(code)
  if(!shown.size) shown.set(viewCurrency || state.settings.currency,0n)
  const allMonths=filtering && $('#filterScope').value==='all'
  $('#totalLabel').textContent={expense:'Total spent',deposit:'Total money in',transfer:'Total transferred'}[totalKind]+
    (filtering?' · '+matches.length+(matches.length===1?' match':' matches')+(allMonths?', all months':''):'')
  $('#monthTotals').replaceChildren(...byCode(shown).map(([currency,total])=>{
    const item=node('div')
    item.append(node('small',(converting()?'≈ ':'')+currency),node('strong',state.settings.totalsHidden?'••••':decimal(total,currency)))
    return item
  }))
  const names=new Map(state.categories.map(c=>[c.id,categoryLabel(c)]))
  const fullGroups=searching ? new Map(groupActivity(visible,view).map(group=>[group.key,group.entries])) : null
  const sections=groups.map(group=>{
    const fullGroup=fullGroups?.get(group.key) ?? group.entries
    const byDate=view==='day', first=group.entries[0].record, paymentView=view==='payment', expenses=group.kind==='expense'
    const label=byDate?dayLabel(group.key,searching || pendingOnly || !calendar):expenses && !paymentView?names.get(first.categoryId):group.label
    const groupId=byDate?'date:'+group.key:view+':'+(!expenses?group.kind:paymentView?first.paymentId:first.categoryId)
    const element=ledgerGroup(groupId,label,group.entries,names,searching,fullGroup,!byDate)
    const payment=paymentView && expenses && paymentsById.get(first.paymentId)
    if(payment) {
      const title=element.querySelector('summary>span:first-of-type')
      title.classList.add('payment-heading'); title.style.setProperty('--payment',payment.color)
    }
    return element
  })
  const empty=visible.length?'No matching entries.':pendingOnly?'No pending claims.':
    {all:'No entries in this period.',expense:'No expenses in this period.',deposit:'No money in during this period.',transfer:'No transfers in this period.'}[kind]
  $('#records').replaceChildren(...(sections.length?sections:[node('p',empty)]))
}
async function deleteRecord(e) {
  e=original(e)
  const value=e.currency+' '+decimal(e.amount,e.currency)
  if(!confirm('Delete '+e.name+' ('+value+', '+e.date+')?')) return
  await save(data=>{
    const current=data.expenses.find(item=>item.id===e.id)
    check(JSON.stringify(current)===JSON.stringify(e),'Expense changed. Reopen it before deleting.')
    data.expenses=data.expenses.filter(item=>item.id!==e.id)
  })
  if(editor.open) editor.close()
  notice('Expense deleted.')
}
function expenseRow(e,categoryName,showDate=true) {
  const payment=paymentsById.get(e.paymentId), view=$('#viewBy').value
  const face=node('button'), info=node('span')
  const value=e.currency+' '+decimal(e.amount,e.currency)
  face.className='record-face'
  face.setAttribute('aria-label',['Edit '+e.name,value,e.date,payment?.name].filter(Boolean).join(', '))
  if(payment && view!=='payment') {face.classList.add('has-payment');face.style.setProperty('--payment',payment.color)}
  const meta=node('small',[showDate?e.date:null,e.time,view==='category'?null:categoryName,e.note.trim()].filter(Boolean).join(' · '))
  meta.className='record-meta'
  info.append(node('span',e.name),meta)
  if(e.claim) {
    const pending=e.claim.received===null
    const label=pending?'Pending claim':'Claimed'
    const claimAmount=e.currency+' '+decimal(e.claim.received ?? e.claim.expected,e.currency)
    const badge=node('small',label+' · '+claimAmount+(pending?'':' · Paid '+value))
    badge.className=pending?'claim-note':'claim-note reimbursed'; info.append(badge)
  }
  // A converted row says so, and shows the amount as recorded.
  if(isConverted(e)) {const was=original(e); meta.textContent+=' · '+was.currency+' '+decimal(netExpense(was),was.currency)}
  face.append(info,amountNode(isConverted(e)?'≈ ':'',e.currency,decimal(netExpense(e),e.currency)))
  const pending=e.claim && e.claim.received===null
  return swipeRow(face,()=>editExpense(e),{
    leading:[swipeAction('duplicate','Duplicate',()=>duplicateExpense(e))],
    trailing:[pending?swipeAction('claimed','Claimed',()=>markClaimed(e)):null,swipeAction('remove','Delete',()=>deleteRecord(e))].filter(Boolean)})
}
// A Ledger amount with a quieter currency code, so the figures line up and scan quickly.
function amountNode(sign,code,figure) {
  const b=node('b'), unit=node('span',sign+code+' ')
  unit.className='code'; b.append(unit,figure)
  return b
}
// Money in or a transfer, shown in the Ledger and edited in the account dialog.
function movementRow(entry,showDate=true) {
  const r=entry.record, deposit=entry.kind==='deposit', collection=entry.kind+'s'
  const face=node('button'), info=node('span')
  const crossing=!deposit && entry.receivedCurrency!==entry.currency
  const value=entry.currency+' '+decimal(r.amount,entry.currency)+(crossing?' → '+entry.receivedCurrency+' '+decimal(r.received,entry.receivedCurrency):'')
  const title=deposit?r.source:entry.from.name+' → '+entry.to.name
  face.className='record-face '+(deposit?'money-in':'transfer')
  face.setAttribute('aria-label',['Edit '+(deposit?'money in from ':'transfer ')+title,value,r.date].join(', '))
  const kindLabel=deposit?'Money in → '+entry.account.name:crossing?'Transfer · '+rateText(r.amount,entry.currency,r.received,entry.receivedCurrency).split(' · ')[0]:'Transfer'
  const meta=node('small',[showDate?r.date:null,r.time,kindLabel].filter(Boolean).join(' · '))
  meta.className='record-meta'
  info.append(node('span',title),meta)
  face.append(info,crossing?node('b',(isConverted(r)?'≈ ':'')+value):amountNode((isConverted(r)?'≈ ':'')+(deposit?'+':''),entry.currency,decimal(r.amount,entry.currency)))
  return swipeRow(face,()=>accountScreen.open(collection,r),{
    leading:[swipeAction('duplicate','Duplicate',()=>accountScreen.open(collection,null,null,r))],
    trailing:[swipeAction('remove','Delete',async()=>{
      if(await accountScreen.remove(collection,r)) notice(deposit?'Money in deleted.':'Transfer deleted.')
    })]})
}
// Swipe actions. Swiping right pushes the row aside to show Duplicate; swiping left pushes it
// the other way to show Mark claimed (pending claims only) and Delete.
// Both follow the finger; let go past half the actions' width and they settle open.
// iOS can't tick on a swipe, so the tick comes with the tap on an action.
const actionIcons={
  duplicate:'<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/>',
  claimed:'<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.3 2.6 2.6 5-5.4"/>',
  remove:'<path d="M4.5 7h15M10 11v6m4-6v6M6.5 7l.8 11.2A2 2 0 0 0 9.3 20h5.4a2 2 0 0 0 2-1.8L17.5 7M9.5 7V5.2A1.2 1.2 0 0 1 10.7 4h2.6a1.2 1.2 0 0 1 1.2 1.2V7"/>'}
function swipeAction(kind,label,run) {
  const button=node('button'), icon=document.createElementNS('http://www.w3.org/2000/svg','svg')
  button.type='button'; button.className='swipe-action '+kind
  icon.setAttribute('viewBox','0 0 24 24'); icon.setAttribute('aria-hidden','true'); icon.innerHTML=actionIcons[kind]
  button.append(icon,node('span',label))
  on(button,'click',()=>{tick(); closeSwipe(); return run()})
  return button
}
let openSwipe=null
function closeSwipe(except) {
  if(openSwipe && openSwipe!==except) openSwipe.settle(0)
}
// A tap anywhere outside the open row closes it.
document.addEventListener('pointerdown',event=>{
  if(openSwipe && !openSwipe.row.contains(event.target)) closeSwipe()
},true)
function swipeRow(face,edit,{leading=[],trailing=[]}) {
  const row=node('div'), lead=node('div'), trail=node('div')
  row.className='record-item'; lead.className='swipe-actions leading'; trail.className='swipe-actions trailing'
  lead.append(...leading); trail.append(...trailing)
  // Tiles of 84px with 6px gaps and 6px padding at the ends.
  const width=panel=>panel.childElementCount*90+6
  row.style.setProperty('--lead-w',width(lead)+'px'); row.style.setProperty('--trail-w',width(trail)+'px')
  const place=x=>{row.style.setProperty('--x',x+'px'); lead.inert=x<=0; trail.inert=x>=0}
  let start=null, offset=0, swiped=false
  const state={row,settle(x) {
    offset=x
    row.classList.remove('dragging'); row.classList.toggle('open',x!==0)
    place(x)
    if(x!==0) {closeSwipe(state); openSwipe=state} else if(openSwipe===state) openSwipe=null
  }}
  state.settle(0)
  face.addEventListener('pointerdown',event=>{
    if(!event.isPrimary || event.button!==0) return
    start={x:event.clientX,y:event.clientY,from:offset,horizontal:null,id:event.pointerId}
    swiped=false
  })
  face.addEventListener('pointermove',event=>{
    if(!start || event.pointerId!==start.id) return
    const dx=event.clientX-start.x, dy=event.clientY-start.y
    // Decide once, after a little travel, whether this is a swipe or a scroll.
    if(start.horizontal===null) {
      if(Math.hypot(dx,dy)<8) return
      start.horizontal=Math.abs(dx)>Math.abs(dy)
      if(!start.horizontal) {start=null; return}
      face.setPointerCapture(event.pointerId); row.classList.add('dragging','open')
    }
    const max=width(lead), min=-width(trail)
    // Past the actions the row moves at a third of the finger's speed, like iOS.
    let x=start.from+dx
    if(x>max) x=max+(x-max)/3
    if(x<min) x=min+(x-min)/3
    if(!max && x>0) x/=4
    if(!min && x<0) x/=4
    place(x)
  })
  function release(event) {
    if(!start || event.pointerId!==start.id) return
    const moved=start.horizontal
    start=null
    if(!moved) return
    swiped=true
    const x=parseFloat(row.style.getPropertyValue('--x')) || 0, max=width(lead), min=-width(trail)
    state.settle(max && x>max/2?max:min && x<min/2?min:0)
  }
  face.addEventListener('pointerup',release)
  face.addEventListener('pointercancel',event=>{if(start?.horizontal) release(event); start=null})
  on(face,'click',event=>{
    if(swiped && event.detail!==0){swiped=false; return}
    if(offset!==0) state.settle(0)
    else {closeSwipe(); edit()}
  })
  row.append(lead,trail,face); return row
}
// A new expense like an existing one, dated now; claims are never copied.
function duplicateExpense(e) {
  e=original(e); resetEntry()
  copiedAccount=e.accountId
  f.purpose.value=e.name; f.currency.value=e.currency; f.amount.value=decimal(e.amount,e.currency)
  f.category.value=e.categoryId; f.note.value=e.note
  paymentOptions(e.paymentId ?? '')
  accountOptions(e.accountId)
  showCategoryField()
  form.querySelector('details').open=Boolean(e.note)
  $('#editorTitle').textContent='Duplicate expense'
  $('#editorKinds').hidden=true
  editor.showModal()
}
async function markClaimed(e) {
  e=original(e)
  const claimed=e.currency+' '+decimal(e.claim.expected,e.currency)
  if(!confirm('Mark '+claimed+' as received for '+e.name+'?')) return
  await save(data=>{
    const current=data.expenses.find(item=>item.id===e.id)
    check(JSON.stringify(current)===JSON.stringify(e),'Expense changed. Reopen it before marking it claimed.')
    current.claim={...current.claim,received:current.claim.expected}
  })
  notice('Claim received: '+claimed+'.')
}
$('#chartGroup').addEventListener('change',renderRecords)
// Analytics shows one currency: the one in the title bar, or with All, the one Insights last
// pointed to, else the default currency.
let chartCurrency=''
const chartPalette=['#1864ab','#dc7926','#098577','#aa477e','#78872e','#705ca7','#ba5346','#487a91']
// Some themes colour their charts in their own key, led by their two colours: gold and aubergine,
// ultramarine and coral, ember and teal; inks for Paper Ledger. Mid-tones, so slices stand out on
// light and dark cards.
const themePalettes={
  'Fuji':['#3573aa','#c49a8f','#7f9a86','#b9a77a','#8b8fb3','#d3b4b8','#5f7f8f','#a19a8f'],
  'Sunset':['#c8553d','#5b5f9e','#e0a03a','#8a4f7d','#3f8a8c','#e27d8c','#7a8f4a','#8f7a72'],
  'Paper Ledger':['#5a4a3a','#8a3a30','#3f5f73','#6f7a45','#a57a3c','#6b4f6e','#4f7466','#9a8a74']
}
function categoryColors(categories) {
  const palette=themePalettes[state.settings.theme] ?? chartPalette
  return new Map(categories.map((c,i)=>[c.id,palette[i] ?? 'hsl('+Math.round(i*137.508)%360+' 56% '+(i%2?42:56)+'%)']))
}
function comparisonText(code) {
  const {difference,hasPrior,partial}=compareRange(ledgerView.expenses,range,code,localDate())
  const period=range.kind!=='month'?'the preceding period':partial?'the same period last month':'the previous month'
  if(!hasPrior) return 'No '+code+' expenses recorded for '+period+'.'
  if(difference===0n) return 'Same spending as '+period
  const change=decimal(difference<0n?-difference:difference,code)
  return code+' '+change+(difference>0n?' more than ':' less than ')+period
}
// What is picked on the Analytics page: a category or payment type (group) and a day or month (span).
// Each filters the rest of the page; a new period, currency or grouping clears them.
let pick={hasGroup:false,group:null,span:null,context:''}, donutSlices=[]
// After a tap, anchor() gives the element tapped (or its new copy); it stays where it was on screen,
// whatever changes above or below it. Safari does not do this by itself. While it redraws, the page
// keeps its height; then it is made just tall enough to reach the bottom of the screen at the new
// scroll position, so a shorter list cannot pull the page up under the finger.
// Analytics is drawn only while its page is showing; otherwise it is marked stale and drawn when
// the tab opens, so opening the app does not draw charts nobody sees yet.
let analyticsStale=false
function refreshAnalytics(anchor) {
  if($('#analytics').hidden) {analyticsStale=true; return}
  analyticsStale=false
  const page=$('#analytics'), before=anchor?.()?.getBoundingClientRect().top
  if(before!==undefined) page.style.minHeight=Math.max(page.offsetHeight,parseFloat(page.style.minHeight) || 0)+'px'
  // The list is redrawn, so the row that was open closes, and a newly picked one opens, with the
  // same motion as any other section, starting from how they looked before the tap.
  const openRow=()=>$('#categorySummary').querySelector(':scope > li > details[open]')
  const wasOpen=openRow(), wasGroup=wasOpen?.parentElement.dataset.group, wasHeight=wasOpen?.getBoundingClientRect().height
  const records=ledgerView.expenses.filter(e=>withinRange(e.date,range)), totals=currencyTotals(records)
  renderAnalytics(records.filter(e=>netExpense(e)>0),new Map([...totals].filter(([,n])=>n>0n)))
  if(anchor) {
    const nowOpen=openRow(), nowGroup=nowOpen?.parentElement.dataset.group
    if(wasOpen && wasGroup!==nowGroup) {
      const old=$('#categorySummary').querySelector('[data-group="'+CSS.escape(wasGroup)+'"] > details')
      if(old) collapseFrom(old,wasHeight)
    }
    if(nowOpen && nowGroup!==wasGroup) expandFrom(nowOpen)
  }
  const after=anchor?.()?.getBoundingClientRect().top
  if(before===undefined || after===undefined) return
  // Grow first if needed, scroll, then let go of any extra, so the scroll is never cut short.
  const shift=after-before, needed=Math.max(0,innerHeight-(page.getBoundingClientRect().top-shift))
  page.style.minHeight=Math.max(needed,parseFloat(page.style.minHeight))+'px'
  window.scrollBy(0,shift)
  page.style.minHeight=needed+'px'
}
function pickGroup(id,anchor) {
  tick()
  pick=pick.hasGroup && pick.group===id?{...pick,hasGroup:false,group:null}:{...pick,hasGroup:true,group:id}
  refreshAnalytics(anchor)
}
function pickSpan(key,anchor) {
  tick()
  pick={...pick,span:pick.span?.key===key?null:{key,...spanOf(key)}}
  refreshAnalytics(anchor)
}
function renderAnalytics(records,totals) {
  $('#analyticsMonth').textContent=$('#monthLabel').textContent
  $('#analyticsPrev').disabled=$('#prevMonth').disabled
  $('#analyticsNext').disabled=$('#nextMonth').disabled
  // Spending or Insights: one view at a time, so neither page grows long.
  for(const button of $('#analyticsView').children) if(button.dataset.view) button.setAttribute('aria-pressed',String(button.dataset.view===analyticsView))
  glide($('#analyticsView'))
  $('#insights').hidden=analyticsView!=='insights'
  if(analyticsView==='insights') {showInsights(); return}
  const codes=[...totals.keys()].sort().filter(c=>!viewCurrency || c===viewCurrency)
  $('#analyticsEmpty').hidden=!!codes.length
  $('#breakdown').hidden=!codes.length
  const expensed=ledgerView.expenses.some(e=>withinRange(e.date,range) && inCurrency(e,viewCurrency)), only=viewCurrency?viewCurrency+' ':''
  $('#analyticsEmpty').textContent=expensed?'No '+only+'spending after reimbursements in this period.':'No '+only+'expenses in this period.'
  if(!codes.length) return
  const code=codes.includes(chartCurrency)?chartCurrency:codes.includes(state.settings.currency)?state.settings.currency:codes[0]
  const mode=$('#chartGroup').value, byPayment=mode==='payment'
  const field=byPayment?'paymentId':'categoryId'
  const names=byPayment?new Map(state.paymentTypes.map(p=>[p.id,p.name])):new Map(state.categories.map(c=>[c.id,categoryLabel(c)]))
  names.set(null,'Unspecified')
  const context=[range.start,range.end,code,mode].join('/')
  if(pick.context!==context) pick={hasGroup:false,group:null,span:null,context}
  const colors=byPayment?new Map(state.paymentTypes.map(p=>[p.id,p.color])):categoryColors(state.categories)
  colors.set(null,'#788187')
  $('#categorySummary').setAttribute('aria-label','Spending by '+(byPayment?'payment type':'category'))
  const today=localDate(), hide=state.settings.totalsHidden
  const inGroup=e=>!pick.hasGroup || (e[field] ?? null)===pick.group
  const inSpan=e=>!pick.span || (e.date>=pick.span.start && e.date<=pick.span.end)
  const spanLabel=pick.span && (pick.span.key.length===10?shortDate:shortMonth).format(new Date(pick.span.start+'T00:00:00Z'))
  renderPicks(names.get(pick.group),colors.get(pick.group),spanLabel)
  // One chart at the top (bars, calendar or pie), then the list, then the stats. Stats follow both
  // picks; the pie and list follow the span; the bars and calendar follow the group.
  renderStats(periodStats(ledgerView.expenses.filter(inGroup),code,pick.span?{kind:'custom',start:pick.span.start,end:pick.span.end}:range,today),code,hide,spanLabel)
  const shown=records.filter(inSpan)
  const prior=priorAmounts(ledgerView.expenses,code,field,range,today)
  const slices=spendingBreakdown(shown,code,field), stops=[], rows=[]
  const groups=new Map(groupExpenses({expenses:shown.filter(e=>e.currency===code),categories:state.categories,paymentTypes:state.paymentTypes},mode).map(([,items])=>[items[0][field] ?? null,items]))
  const isPicked=id=>pick.hasGroup && (id ?? null)===pick.group
  let start=0, total=0n
  for(const slice of slices) total+=slice.amount
  for(const slice of slices){
    const color=colors.get(slice.id ?? null), picked=isPicked(slice.id)
    const shade=pick.hasGroup && !picked?'color-mix(in srgb,'+color+' 28%,transparent)':color
    const end=start+slice.percent
    const gap=slices.length>1?Math.min(0.22,slice.percent/6):0
    stops.push(shade+' '+start+'% '+(end-gap)+'%')
    if(gap) stops.push('transparent '+(end-gap)+'% '+end+'%')
    start=end
    const row=node('li'), label=node('span',names.get(slice.id ?? null)), value=node('span')
    row.style.setProperty('--slice',color)
    if(pick.hasGroup && !picked) row.className='dimmed'
    if(!hide) value.append(node('b',code+' '+decimal(slice.amount,code)))
    const percent=slice.percent<0.1?'<0.1':String(Number(slice.percent.toFixed(1)))
    const meta=node('span'); meta.className='slice-meta'; meta.append(node('small',percent+'%')); value.append(meta)
    const details=node('details'), summary=node('summary'), purchases=groups.get(slice.id ?? null) ?? []
    details.open=picked
    label.append(node('small',purchases.length+(purchases.length===1?' expense':' expenses')))
    // Against the previous period (not shown for a single day or month): more reads as up, less as down.
    if(!pick.span) {
      const moved=change(slice.amount,prior.get(slice.id ?? null)), chip=node('small',{up:'▲ '+moved.percent+'%',down:'▼ '+Math.abs(moved.percent)+'%',new:'New',same:'Same'}[moved.kind])
      chip.className='change-chip '+moved.kind
      chip.title={up:'More than',down:'Less than',new:'Nothing spent here in',same:'The same as'}[moved.kind]+' the previous period'
      meta.append(chip)
    }
    const share=node('span'); share.className='share-bar'; share.style.setProperty('--share',Math.max(slice.percent,1)+'%')
    summary.append(label,value,share); details.append(summary)
    // Tapping a row picks it (and shows its expenses); tapping it again lets go.
    row.dataset.group=String(slice.id ?? '')
    summary.addEventListener('click',event=>{event.preventDefault(); pickGroup(slice.id ?? null,()=>$('#categorySummary').querySelector('[data-group="'+CSS.escape(String(slice.id ?? ''))+'"]'))})
    for(const e of purchases) {
      const purchase=node('button'), info=node('span',e.name)
      purchase.type='button'; purchase.className='analytics-purchase'
      purchase.setAttribute('aria-label','Edit '+e.name)
      info.append(node('small',[e.date,e.time].filter(Boolean).join(' · ')))
      if(byPayment && e.claim?.received) info.append(node('small','Paid '+code+' '+decimal(e.amount,code)))
      purchase.append(info,node('span',hide?'••••':code+' '+decimal(netExpense(e),code)))
      purchase.addEventListener('click',()=>editExpense(e))
      details.append(purchase)
    }
    row.append(details); rows.push(row)
  }
  donutSlices=slices
  $('#pie').style.background=stops.length?'conic-gradient('+stops.join(', ')+')':'var(--wash)'
  $('#categorySummary').replaceChildren(...(rows.length?rows:[node('li',pick.span?'No spending on '+spanLabel+'.':'No spending.')]))
  // The centre: the picked group's share, or everything shown.
  const chosen=slices.find(slice=>isPicked(slice.id))
  $('#donutLabel').textContent=pick.hasGroup?names.get(pick.group):pick.span?'Spent · '+spanLabel:'Total spent'
  $('#chartTotal').textContent=hide?'••••':decimal(pick.hasGroup?chosen?.amount ?? 0n:total,code)
  $('#donutCurrency').textContent=pick.hasGroup && !hide?code+' · '+(chosen?Number(chosen.percent.toFixed(1)):0)+'%':code
  const filtered=pick.hasGroup || pick.span
  $('#chartComparison').hidden=hide && !filtered
  $('#chartComparison').textContent=filtered?'Tap the centre to show everything':hide?'':comparisonText(code)
  const all=spendingSeries(ledgerView.expenses,code,range)
  renderDaily(all,pick.hasGroup?spendingSeries(ledgerView.expenses.filter(inGroup),code,range):null,code,today,hide,pick.hasGroup?colors.get(pick.group):null)
}
// Insights look at one month: the Ledger's month, or this month for other ranges, in one currency.
const analyticsViewKey='recorder-analytics-view'
let analyticsView=localStorage.getItem(analyticsViewKey)==='insights'?'insights':'spending'
function showInsights() {
  $('#analyticsEmpty').hidden=true; $('#breakdown').hidden=true
  const today=localDate(), month=range.kind==='month'?range.start.slice(0,7):today.slice(0,7), from=shiftMonth(month,-6)
  const recent=ledgerView.expenses.filter(e=>e.date.slice(0,7)>=from && e.date.slice(0,7)<=month && netExpense(e)>0)
  const found=[...new Set(recent.map(e=>e.currency))].sort(), codes=found.length?found:[state.settings.currency]
  const code=viewCurrency || (codes.includes(chartCurrency)?chartCurrency:codes.includes(state.settings.currency)?state.settings.currency:codes[0])
  renderInsights({expenses:ledgerView.expenses,recurring:state.recurring,categories:state.categories,code,month,today,
    hide:state.settings.totalsHidden,tick,rerender:()=>refreshAnalytics(),
    onPick:categoryId=>{
      // Show that category's spending for the month on the Spending view.
      analyticsView='spending'; localStorage.setItem(analyticsViewKey,analyticsView)
      if(range.kind!=='month' || range.start.slice(0,7)!==month) range=calendarMonth(month)
      $('#chartGroup').value='category'; chartCurrency=code
      pick={hasGroup:true,group:categoryId,span:null,context:[range.start,range.end,code,'category'].join('/')}
      renderRecords(); window.scrollTo({top:0})
    }})
}
for(const button of $('#analyticsView').querySelectorAll('button')) button.addEventListener('click',()=>{
  if(button.dataset.view===analyticsView) return
  tick()
  analyticsView=button.dataset.view; localStorage.setItem(analyticsViewKey,analyticsView)
  refreshAnalytics(()=>$('#analyticsView'))
})
// Chips for what is picked, each with × to let go of it.
function renderPicks(groupName,groupColor,spanLabel) {
  const chip=(text,clear,color)=>{
    const button=node('button'), label=node('span',text)
    button.type='button'; button.className='pick-chip'; button.setAttribute('aria-label','Remove filter '+text)
    if(color) {button.style.setProperty('--dot',color); button.classList.add('has-dot')}
    button.append(label,node('span','×'))
    button.addEventListener('click',()=>{tick(); clear(); refreshAnalytics(()=>$('#analyticsStats'))})
    return button
  }
  $('#analyticsPicks').replaceChildren(...[
    pick.hasGroup?chip(groupName,()=>{pick={...pick,hasGroup:false,group:null}},groupColor):null,
    pick.span?chip(spanLabel,()=>{pick={...pick,span:null}}):null].filter(Boolean))
}
// Daily average, number of expenses and the largest one, for the period so far.
// Per day and the count side by side; the largest expense gets a full row, since its name can be long.
// Tap it to edit that expense.
function renderStats(stats,code,hide,spanLabel) {
  const money=value=>hide?'••••':formatMoney(value,code)
  const tile=(label,value,detail)=>{
    const box=node('div'); box.className='stat-tile'
    const figure=node('strong',value); figure.classList.toggle('long',value.length>9)
    box.append(node('small',label),figure); if(detail) box.append(node('span',detail))
    return box
  }
  const tiles=[
    tile('Per day',money(stats.dailyAverage),code+' · over '+stats.days+(stats.days===1?' day':' days')),
    tile('Expenses',String(stats.count),spanLabel?'on '+spanLabel:'this period')]
  const e=stats.largest
  if(e) {
    const largest=node('button'), text=node('span')
    largest.type='button'; largest.className='stat-tile largest'
    largest.setAttribute('aria-label','Largest expense: '+e.name+(hide?'':', '+code+' '+formatMoney(BigInt(netExpense(e)),code))+'. Edit it')
    text.append(node('small','Largest'),node('span',e.name),node('small',shortDate.format(new Date(e.date+'T00:00:00Z'))))
    const figure=money(BigInt(netExpense(e))), amount=node('strong',figure); amount.append(node('small',code))
    amount.classList.toggle('long',figure.length>9)
    largest.append(text,amount)
    largest.addEventListener('click',()=>editExpense(e))
    tiles.push(largest)
  } else {
    // Kept at the same height when nothing matches, so the page below does not move.
    const none=node('div'), text=node('span')
    none.className='stat-tile largest'
    text.append(node('small','Largest'),node('span','None'),node('small','\u00a0'))
    none.append(text,node('strong','–'))
    tiles.push(none)
  }
  $('#analyticsStats').replaceChildren(...tiles)
}
// Bars for each day (or month, for long ranges); days still to come are faint.
const shortDate=new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',timeZone:'UTC'})
const shortMonth=new Intl.DateTimeFormat(undefined,{month:'short',year:'2-digit',timeZone:'UTC'})
function renderDaily({unit,points},part,code,today,hide,partColor) {
  const label=key=>unit==='month'?shortMonth.format(new Date(key+'-01T00:00:00Z')):shortDate.format(new Date(key+'T00:00:00Z'))
  const max=points.reduce((m,p)=>p.amount>m?p.amount:m,0n)
  const shown=part?.points ?? points
  const top=shown.reduce((m,p)=>p.amount>m?p.amount:m,0n)
  const peak=shown.find(p=>p.amount===top && top>0n)
  const now=unit==='day'?today:today.slice(0,7)
  const asPie=dailyView==='pie'
  $('#dailyTitle').textContent=asPie?'Share of spending':'Spending by '+unit
  const chart=$('#dailyChart')
  chart.style.setProperty('--count',points.length)
  chart.classList.toggle('has-part',Boolean(part)); chart.classList.toggle('has-pick',Boolean(pick.span))
  if(partColor) chart.style.setProperty('--part-color',partColor)
  chart.replaceChildren(...points.map((p,i)=>{
    const bar=node('span'), amount=shown[i].amount
    bar.dataset.key=p.key
    bar.className='bar'+(shown[i]===peak?' peak':'')+(p.key>now?' later':'')+(p.key===now?' now':'')+(pick.span?.key===p.key?' picked':'')
    bar.style.setProperty('--h',max>0n?Math.max(Number(p.amount*1000n/max)/10,p.amount>0n?4:0)+'%':'0%')
    if(part) bar.style.setProperty('--part',p.amount>0n?Number(amount*1000n/p.amount)/10+'%':'0%')
    bar.title=label(p.key)+(hide?'':' · '+code+' '+decimal(amount,code))
    return bar
  }))
  const marks=points.length>1?[points[0],points[Math.floor((points.length-1)/2)],points.at(-1)]:points
  $('#dailyAxis').replaceChildren(...marks.map(p=>node('span',label(p.key))))
  chart.setAttribute('aria-label','Spending by '+unit+(peak?', highest on '+label(peak.key)+(hide?'':' with '+code+' '+decimal(peak.amount,code)):', none yet'))
  const picked=pick.span && shown.find(p=>p.key===pick.span.key)
  const asCalendar=unit==='day' && dailyView==='calendar'
  $('#dailyPeak').textContent=picked?label(picked.key)+(hide?'':' · '+code+' '+decimal(picked.amount,code))+' · tap it again to show all':peak?'Highest '+unit+': '+label(peak.key)+(hide?'':' · '+code+' '+decimal(peak.amount,code))+' · tap a '+(asCalendar?'day':'bar')+' to filter':''
  // Bars, a calendar or the pie, one at a time at the top. Only days can be shown as a calendar, so
  // long ranges keep their monthly bars.
  $('#dailyView').querySelector('[data-view=calendar]').hidden=unit!=='day'
  const showing=asPie?'pie':asCalendar?'calendar':'bars'
  for(const button of $('#dailyView').children) if(button.dataset.view) button.setAttribute('aria-pressed',String(button.dataset.view===showing))
  glide($('#dailyView'))
  $('#dailyPanel').hidden=asPie; $('#piePanel').hidden=!asPie
  chart.hidden=$('#dailyAxis').hidden=asCalendar
  $('#dailyCalendar').hidden=!asCalendar
  if(asCalendar) renderCalendar(shown,code,today,hide,top)
}
// The period's days as a month grid, each shaded by what was spent, in five steps against the highest day.
const dailyViewKey='recorder-daily-view'
let dailyView=['calendar','pie'].includes(localStorage.getItem(dailyViewKey))?localStorage.getItem(dailyViewKey):'bars'
const longDate=new Intl.DateTimeFormat(undefined,{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'})
const weekdayName=new Intl.DateTimeFormat(undefined,{weekday:'narrow',timeZone:'UTC'})
// 0 for Sunday … 6 for Saturday, from the locale's own week; Monday where the browser can't say.
function firstWeekday() {
  try {
    const locale=new Intl.Locale(navigator.language), info=locale.getWeekInfo?.() ?? locale.weekInfo
    if(info?.firstDay) return info.firstDay%7
  } catch {}
  return 1
}
function renderCalendar(points,code,today,hide,top) {
  const amounts=new Map(points.map(p=>[p.key,p.amount]))
  const firstDay=firstWeekday(), weeks=calendarWeeks(range,firstDay)
  const months=new Set(points.map(p=>p.key.slice(0,7))).size
  // 2023-01-01 was a Sunday, so day 1+n is weekday n.
  $('#calWeekdays').replaceChildren(...Array.from({length:7},(_,i)=>node('span',weekdayName.format(new Date(Date.UTC(2023,0,1+(firstDay+i)%7))))))
  $('#calDays').classList.toggle('has-pick',Boolean(pick.span))
  $('#calDays').replaceChildren(...weeks.flat().map(key=>{
    if(!key) {const blank=node('span'); blank.className='cal-blank'; return blank}
    const amount=amounts.get(key) ?? 0n, day=Number(key.slice(8))
    const cell=node('button',months>1 && day===1?shortDate.format(new Date(key+'T00:00:00Z')):String(day))
    cell.type='button'; cell.dataset.key=key
    cell.className='cal-day shade-'+shadeStep(amount,top)+(key>today?' later':'')+(key===today?' now':'')+(pick.span?.key===key?' picked':'')+(months>1 && day===1?' month-start':'')
    cell.setAttribute('aria-pressed',String(pick.span?.key===key))
    cell.setAttribute('aria-label',longDate.format(new Date(key+'T00:00:00Z'))+(key===today?', today':'')+', '+(hide?'amount hidden':amount>0n?code+' '+decimal(amount,code):'nothing spent'))
    return cell
  }))
}
$('#calDays').addEventListener('click',event=>{
  const cell=event.target.closest('.cal-day')
  if(cell) pickSpan(cell.dataset.key,()=>$('#dailyCalendar'))
})
for(const button of $('#dailyView').querySelectorAll('button')) button.addEventListener('click',()=>{
  if(button.dataset.view===dailyView) return
  tick()
  dailyView=button.dataset.view; localStorage.setItem(dailyViewKey,dailyView)
  refreshAnalytics(()=>$('#dailyView'))
})
// Tap a bar (anywhere in its column) to pick that day or month.
$('#dailyChart').addEventListener('click',event=>{
  const bars=[...$('#dailyChart').children]
  if(!bars.length) return
  const centre=bar=>{const r=bar.getBoundingClientRect(); return r.left+r.width/2}
  const nearest=bars.reduce((best,bar)=>Math.abs(centre(bar)-event.clientX)<Math.abs(centre(best)-event.clientX)?bar:best)
  pickSpan(nearest.dataset.key,()=>$('#dailyChart'))
})
// Tap a slice of the donut to pick it, or the centre to show everything again.
$('#pie').addEventListener('click',event=>{
  const r=$('#pie').getBoundingClientRect(), x=event.clientX-r.left-r.width/2, y=event.clientY-r.top-r.height/2
  const distance=Math.hypot(x,y)/(r.width/2)
  if(distance>1.04) return
  if(distance<0.6) {
    if(!pick.hasGroup && !pick.span) return
    tick(); pick={...pick,hasGroup:false,group:null,span:null}; refreshAnalytics(()=>$('#pie')); return
  }
  const slice=sliceAt(donutSlices,(Math.atan2(x,-y)*180/Math.PI+360)%360)
  if(slice) pickGroup(slice.id ?? null,()=>$('#pie'))
})
const rangeForm=$('#rangeForm'), fields=rangeForm.elements
function showRangeDates() {
  const custom=fields.preset.value==='custom'
  $('#rangeDates').hidden=!custom
  fields.from.disabled=fields.through.disabled=!custom
}
function openRangePicker() {
  const month=localDate().slice(0,7)
  fields.preset.value=range.kind==='rolling'?'rolling':
    range.kind==='month' && range.start.startsWith(month)?'this':
    range.kind==='month' && range.start.startsWith(shiftMonth(month,-1))?'last':'custom'
  fields.from.value=range.start; fields.through.value=range.end
  fields.through.setCustomValidity('')
  showRangeDates(); $('#rangeDialog').showModal()
}
for(const label of ['#monthLabel','#analyticsMonth']) on($(label),'click',openRangePicker)
fields.preset.addEventListener('change',()=>{fields.through.setCustomValidity('');showRangeDates()})
rangeForm.addEventListener('input',()=>fields.through.setCustomValidity(''))
on(rangeForm,'submit',()=>{
  const today=localDate(), month=today.slice(0,7)
  switch(fields.preset.value) {
    case 'this': range=calendarMonth(month); break
    case 'last': range=calendarMonth(shiftMonth(month,-1)); break
    case 'rolling': range=lastThirtyDays(today); break
    case 'custom':
      if(fields.from.value>fields.through.value) {
        fields.through.setCustomValidity('End date must be on or after the start date.')
        fields.through.reportValidity(); return
      }
      range={kind:'custom',start:fields.from.value,end:fields.through.value}; break
  }
  tick()
  $('#rangeDialog').close(); renderRecords()
})
$('#filterScope').addEventListener('change',renderRecords)
// A new month eases in from the side it lies on: the label, the totals and the entries or charts.
const monthParts=['#monthLabel','#monthTotals','#records','#analyticsMonth','#insights','#breakdown','#analyticsEmpty']
for(const [button,step] of [['#prevMonth',-1],['#nextMonth',1],['#analyticsPrev',-1],['#analyticsNext',1]]) {
  $(button).addEventListener('click',()=>{
    range=calendarMonth(shiftMonth(range.start.slice(0,7),step))
    renderRecords()
    for(const part of monthParts) enter($(part),step)
  })
}
$('#search').addEventListener('input',renderRecords)
$('#viewBy').addEventListener('change',renderRecords)
async function save(change) {state=await update(change); render()}
// A row in a Settings list (categories, payment types): tap it to show its fields, with Save and,
// where allowed, Delete. Shared look with Settings › Recurring.
function editRow(mark,title,detail) {
  const row=node('details'), summary=node('summary'), text=node('span'), form=node('form'), buttons=node('div')
  row.className='edit-row'; buttons.className='edit-buttons'
  if(!mark.className) mark.className='row-mark'
  mark.setAttribute('aria-hidden','true')
  text.append(node('span',title)); if(detail) text.append(node('small',detail))
  summary.append(mark,text,node('span'))
  form.append(buttons); row.append(summary,form)
  return {row,form,buttons}
}
function categoryRow(c) {
  const {row,form,buttons}=editRow(node('span',c.emoji || '🏷️'),c.name)
  const input=node('input'), emoji=node('input'), nameLabel=node('label','Name'), emojiLabel=node('label','Emoji')
  const saveButton=node('button','Save'), del=node('button','Delete')
  saveButton.className='primary'; del.className='sheet-delete'; del.type='button'
  input.value=c.name; input.required=true; input.autocomplete='off'; emoji.value=c.emoji
  emoji.placeholder='🏷️'; emoji.maxLength=64
  nameLabel.append(input); emojiLabel.append(emoji)
  const fields=node('div'); fields.className='category-fields'; fields.append(nameLabel,emojiLabel)
  form.prepend(fields); buttons.append(del,saveButton)
  on(form,'submit',async event=>{
    event.preventDefault()
    tick()
    if(!confirm('Save changes to '+c.name+'?')) return
    await save(data=>{
      const target=data.categories.find(item=>item.id===c.id)
      check(target,'Category no longer exists.')
      target.name=input.value.trim(); target.emoji=emoji.value.trim()
    })
  })
  on(del,'click',async()=>{
    const unused=data=>{
      check(!data.expenses.some(e=>e.categoryId===c.id),'This category is in use. Edit those expenses before deleting it.')
      check(!data.recurring.some(r=>r.entry.categoryId===c.id),'A recurring item uses this category. Delete it in Settings › Recurring first.')
    }
    unused(state)
    if(!confirm('Delete '+c.name+'?')) return
    await save(data=>{unused(data); data.categories=data.categories.filter(item=>item.id!==c.id)})
  })
  return row
}
// One-line summaries on the Settings list; the full controls live in each row's sheet.
const count=(n,word)=>n+' '+word+(n===1?'':'s')
function renderSettingsSummary() {
  const s=state.settings, theme=s.theme
  $('#sumAppearance').textContent=theme==='Teal'?'OG-'+theme:theme
  $('#sumCurrencies').textContent=s.currency+' · '+s.enabled.length+' enabled'
  $('#sumPayments').textContent=count(state.paymentTypes.length,'type')
  $('#sumCategories').textContent=count(state.categories.length,'category').replace('categorys','categories')
  const last=s.lastBackup, days=typeof last==='number'?Math.floor((Date.now()-last)/86400000):null
  $('#sumBackup').textContent=days===null?'No backup yet':days===0?'Backed up today':'Last backup '+count(days,'day')+' ago'
  $('#sumBackup').classList.toggle('overdue',!$('#reminder').hidden)
  $('#sumAbout').textContent='Version '+releases[0][0]
}
for(const row of document.querySelectorAll('.settings-row')) on(row,'click',()=>{
  const sheet=$('#'+row.dataset.sheet)
  if(sheet.id==='settingsAbout') refreshStorageInfo()
  sheet.showModal()
})
for(const sheet of document.querySelectorAll('.settings-sheet')) sheet.querySelector('.sheet-close').addEventListener('click',()=>sheet.close())
async function refreshStorageInfo() {
  const storage=navigator.storage
  const [estimate,persistence]=await Promise.allSettled([
    Promise.resolve().then(()=>storage?.estimate?.()),
    Promise.resolve().then(()=>storage?.persisted?.())
  ])
  const bytes=estimate.value?.usage
  let usage='Usage unavailable'
  if(Number.isFinite(bytes) && bytes>=0) {
    const units=['B','KB','MB','GB','TB']
    let size=bytes, unit=0
    while(size>=1000 && unit<units.length-1){size/=1000; unit++}
    usage='About '+size.toLocaleString(undefined,{maximumFractionDigits:1})+' '+units[unit]+' used'
  }
  const granted=persistence.value
  const status=granted===true?'granted':granted===false?'not granted':'unknown'
  $('#storageInfo').textContent=usage+' · Persistent storage '+status
}
// Switching tabs slides the highlight along the bar and brings the page in from the side it is on.
const tabs=[...document.querySelectorAll('.tab')], pageScroll=new Map()
for(const btn of tabs) on(btn,'click',()=>{
  const current=tabs.find(tab=>tab.hasAttribute('aria-current'))
  if(btn===current) return
  tick()
  pageScroll.set(current.dataset.page,scrollY)
  $('#pageTitle').textContent=btn.textContent
  $('#toggleHidden').hidden=btn.dataset.page==='settings'
  for(const tab of tabs){
    const active=tab===btn
    if(active) tab.setAttribute('aria-current','page'); else tab.removeAttribute('aria-current')
    $('#'+tab.dataset.page).hidden=!active
  }
  renderViewCurrency()
  glide($('.bottom-nav'))
  // Each page keeps its own scroll position, as tabs do on iPhone.
  scrollTo(0,pageScroll.get(btn.dataset.page) ?? 0); updateTitle()
  if(btn.dataset.page==='analytics' && analyticsStale) refreshAnalytics()
  enterPage($('#'+btn.dataset.page),Math.sign(tabs.indexOf(btn)-tabs.indexOf(current)))
})
// The page title shrinks into the bar as the page scrolls.
const updateTitle=largeTitle(document.querySelector('header'))
// Safari on iPhone only shows :active (the press dimming) when the page listens for touches.
document.addEventListener('touchstart',()=>{},{passive:true})
// Haptics are a device preference, kept outside the ledger. Toggling the switch itself ticks.
$('#hapticsToggle').checked=hapticsOn()
$('#hapticsToggle').addEventListener('change',e=>setHaptics(e.target.checked))
on($('#enableCurrency'),'submit',async e=>{
  const code=e.target.elements.code.value
  tick()
  await save(data=>{if(!data.settings.enabled.includes(code)) data.settings.enabled.push(code)})
})

on(form,'submit',async e=>{
  check(f.amount.value.trim(),'Enter an amount.')
  pad.settle()
  const values=Object.fromEntries(new FormData(form)), original=editing
  // Record (on a new entry) saves and starts the next one; Done saves and closes.
  const next=!original && e.submitter?.dataset.record!==undefined
  const chosen=values.category==='+'?category(values.newCategory,values.newEmoji):null
  const from=original?null:conversionSource()
  if(from) check(values.charged.trim(),'Enter the amount charged to '+from.name+'.')
  const record={version:5,accountId:from?null:values.account || null,paymentId:values.payment || null,id:original?.id ?? id(),
    // Left empty, the name is the category's, e.g. "Food & drink".
    name:values.purpose.trim() || (chosen ?? state.categories.find(c=>c.id===values.category))?.name || 'Expense',
    amount:amount(values.amount.trim(),values.currency),currency:values.currency,
    categoryId:chosen?.id ?? values.category,date:values.date,time:values.time,note:values.note}
  record.claim=readClaim(values,record.amount)
  // The entry is valid: tick now, while iOS still treats this as the tap on Save.
  tick()
  const claiming=record.claim?.received!=null && original?.claim?.received!==record.claim.received
  if(claiming && !confirm('Confirm '+record.currency+' '+decimal(record.claim.received,record.currency)+' received for '+record.name+'?')) return
  if(original && !claiming && !confirm('Save changes to '+original.name+'?')) return
  await save(data=>{
    if(chosen) data.categories.push(chosen)
    if(!original && from) {
      const pair=convertedPurchase(data,record,from.id,values.through,amount(values.charged.trim(),from.currency))
      data.transfers.push(pair.transfer); data.expenses.push(pair.expense)
      return
    }
    if(!original) {
      data.expenses.push(record)
      if(values.repeat) data.recurring.push(ruleFrom('expense',record,values.repeat))
      return
    }
    const index=data.expenses.findIndex(e=>e.id===original.id)
    check(JSON.stringify(data.expenses[index])===JSON.stringify(original),'Expense changed or was deleted. Reopen it to edit.')
    data.expenses[index]=record
  })
  if(!original) rememberEntry(values.currency,values.payment ?? '',from?from.id:values.account ?? '')
  openGroups.set('date:'+record.date,true); openGroups.set('category:'+record.categoryId,true)
  if(next) {
    // Ready for the next receipt: same date, time, currency, payment, account and category.
    const keep={date:values.date,time:values.time,account:f.account.value,payment:f.payment.value}
    resetEntry()
    f.date.value=keep.date; f.time.value=keep.time
    f.category.value=record.categoryId; showCategoryField()
    paymentOptions(keep.payment); accountOptions(keep.account)
    renderRecords()
    notice('Saved. Ready for the next one.')
    return
  }
  editor.close()
  resetEntry()
  f.category.value=record.categoryId; showCategoryField(); renderRecords()
  notice(original?'Changes saved.':from?'Expense saved, with a transfer of '+from.currency+' '+decimal(amount(values.charged.trim(),from.currency),from.currency)+' from '+from.name+'.':values.repeat?'Expense saved. It repeats '+values.repeat+'.':'Expense saved.')
})
on($('#addCat'),'submit',async e=>{
  const fields=e.target.elements
  tick()
  await save(data=>{data.categories.push(category(fields.name.value,fields.emoji.value))})
  e.target.reset()
})
on($('#defaultCurrency'),'change',async e=>{
  const code=e.target.value
  if(!confirm('Use '+code+' as your default currency?')) {render();return}
  // Exchange rates follow the default currency when it has a rate; every conversion stays the same.
  await save(data=>{data.settings.currency=code; data.settings.rates=rebase(data.settings.rates,code)}); if(!editing) f.currency.value=code
})
// Settings › Currencies › Exchange rates: one row per enabled currency, "1 USD = [4.42] MYR",
// typed by the user or fetched on request. Used only to show amounts in one currency.
const rateDate=new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
function renderRates() {
  const rates=state.settings.rates, base=rates.base
  $('#ratesBase').textContent=base
  $('#rateList').replaceChildren(...state.settings.enabled.filter(c=>c!==base).map(code=>{
    const entry=rates.values[code], row=node('label'), input=node('input'), unit=node('span',base), meta=node('small')
    row.className='rate-row'
    input.inputMode='decimal'; input.autocomplete='off'; input.placeholder='No rate'; input.value=entry?.rate ?? ''
    input.setAttribute('aria-label','Value of 1 '+code+' in '+base)
    meta.textContent=entry?(entry.source==='ecb'?'ECB · ':'Typed · ')+rateDate.format(new Date(entry.date+'T00:00:00Z')):''
    input.addEventListener('change',async()=>{
      try {await save(data=>{data.settings.rates=setRate(data.settings.rates,code,input.value,localDate())})}
      catch(error) {notice(error.message); input.value=entry?.rate ?? ''}
    })
    row.append(node('span','1 '+code+' ='),input,unit,meta)
    return row
  }))
  $('#rateList').hidden=!$('#rateList').children.length
}
// The only request the app makes besides loading itself, and only on this tap: today's reference
// rates from the European Central Bank, through Frankfurter. It sends the base currency code only.
on($('#fetchRates'),'click',async()=>{
  const status=$('#ratesStatus'), base=state.settings.rates.base
  if(!navigator.onLine) {status.textContent='You’re offline. Connect to the internet, or type the rates yourself.'; return}
  status.textContent='Getting rates…'; $('#fetchRates').disabled=true
  try {
    let reply
    try {reply=await fetch('https://api.frankfurter.dev/v1/latest?base='+encodeURIComponent(base),{cache:'no-store',signal:AbortSignal.timeout(12000)})}
    catch {throw new Error('Couldn’t reach the rate service. Check your connection, or type the rates yourself.')}
    if(reply.status===404) throw new Error('The rate service has no rates for '+base+'. Type them yourself.')
    if(!reply.ok) throw new Error('The rate service didn’t answer ('+reply.status+'). Try again later, or type the rates yourself.')
    const json=await reply.json()
    let missing=[]
    await save(data=>{const next=fromFrankfurter(data.settings.rates,json,data.settings.enabled); data.settings.rates=next.rates; missing=next.missing})
    tick()
    status.textContent='European Central Bank rates of '+rateDate.format(new Date(json.date+'T00:00:00Z'))+'.'+(missing.length?' Not available for '+missing.join(', ')+': type '+(missing.length>1?'those':'that one')+' yourself.':'')
  } catch(error) {status.textContent=error.message}
  finally {$('#fetchRates').disabled=false}
})
async function exportFile(json) {
  const now=Date.now(), snapshot=structuredClone(state)
  snapshot.settings.lastExport=now
  if(json) snapshot.settings.lastBackup=now
  const file=new File([json?JSON.stringify(snapshot,null,2):csv(snapshot)],'recorder-'+localDate()+(json?'.json':'.csv'),{type:json?'application/json':'text/csv;charset=utf-8'})
  if(await deliver(file)) {
    await save(data=>{
      data.settings.lastExport=now
      if(json) data.settings.lastBackup=now
    }); notice('Export ready.')
  }
}
on($('#excel'),'click',()=>exportFile(false))
on($('#backup'),'click',()=>exportFile(true))
on($('#importFile'),'change',async e=>{
  const file=e.target.files[0]; e.target.value=''
  if(!file) return
  const text=await file.text()
  if(file.name.toLowerCase().endsWith('.json')){
    const backup=restore(text)
    if(!confirm('Replace this ledger with the backup containing '+backup.expenses.length+' expenses?')) return
    await save(()=>backup); resetEntry()
  } else {
    const preview=importCSV(state,text)
    if(!confirm('Append '+added(state,preview)+' entries? Importing twice creates duplicates.')) return
    await save(data=>importCSV(data,text))
  }
  notice('Import complete.')
})
on($('#clear'),'click',async()=>{
  if(!confirm('Erase every expense, custom category and setting on this device?')) return
  await save(()=>initial()); resetEntry(); notice('Data cleared.')
})
try {
  state=await update(data=>data)
  // The Add expense form is closed on opening (and + prepares it anyway), so it is set up just after
  // the first frame instead of before it.
  render(); requestAnimationFrame(()=>setTimeout(resetEntry))
  // iOS samples the status bar colour again when the page scrolls; a one-pixel nudge after the
  // first frame makes it pick up the theme even if it opened on an older colour.
  requestAnimationFrame(()=>{if(scrollY===0) {scrollTo(0,1); requestAnimationFrame(()=>scrollTo(0,0))}})
  if(!localStorage.getItem('recorder-persistence')){
    await navigator.storage?.persist?.(); localStorage.setItem('recorder-persistence','1')
  }
} catch(error){notice(error.message)}
if('serviceWorker' in navigator) {
  // A release installs in the background and takes over; this page keeps running the old code
  // until it reloads, so say so. The first install (no controller yet) is not an update.
  const updating=!!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(!updating) return
    notice('A new version is ready. Reload to use it.')
    $('#updateStatus').textContent='A new version is ready. Reload to use it.'; $('#reloadApp').hidden=false
  })
  navigator.serviceWorker.register('./sw.js').catch(()=>notice('Offline setup failed. Reload while online to retry.'))
}
// Settings › About: reads the newest version from the server's sw.js (its cache name ends in the
// version number) and, when it is newer than this page's, fetches it so Reload brings it in.
async function checkForUpdate() {
  const status=$('#updateStatus'), current=releases[0][0]
  status.textContent='Checking…'; $('#reloadApp').hidden=true
  let newest
  try {newest=Number((await (await fetch('./sw.js',{cache:'no-store'})).text()).match(/cacheName=prefix\+'v(\d+)'/)?.[1])}
  catch {status.textContent='Couldn’t check: you seem to be offline. The app still works.'; return}
  if(!newest || newest<=current) {status.textContent='You have the newest version (version '+current+').'; return}
  status.textContent='Version '+newest+' is available. Getting it…'
  try {await (await navigator.serviceWorker?.getRegistration())?.update()}
  catch {status.textContent='Couldn’t get version '+newest+'. Try again when you’re online.'; return}
  status.textContent='Version '+newest+' is ready. Reload to use it.'; $('#reloadApp').hidden=false
}
on($('#checkUpdate'),'click',checkForUpdate)
on($('#reloadApp'),'click',()=>location.reload())
window.addEventListener('focus',async()=>{
  if(!state) return
  const latest=await update(data=>data)
  if(JSON.stringify(latest)!==JSON.stringify(state)) {state=latest; render()}
  else recurring.renderDue()
})
