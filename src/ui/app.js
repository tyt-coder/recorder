import {update} from '../db.js'
import {amount,category,check,currencies,themes,decimal,id,initial,localDate} from '../lib/model.js'
import {csv,importCSV,restore} from '../lib/files.js'
import {groupExpenses,monthlyLedger,shiftMonth,currencyTotals,categoryBreakdown} from '../lib/ledger.js'
import {deliver} from './share.js'
const $ = selector=>document.querySelector(selector)
const form=$('#expense'), f=form.elements
let selectedMonth=localDate().slice(0,7)
let state, timer, editing
const categoryLabel = c => [c.emoji,c.name].filter(Boolean).join(' ')
function resetEntry() {
  editing=null
  form.reset()
  const now=new Date()
  f.date.value=localDate(now)
  f.time.value=[now.getHours(),now.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':')
  f.currency.value=state.settings.currency
  $('#saveExpense').textContent='Save expense'
  $('#cancelEdit').hidden=true
  form.querySelector('details').open=false
  showCategoryField()
}
function editExpense(e) {
  editing=e
  f.name.value=e.name; f.amount.value=decimal(e.amount,e.currency)
  f.currency.value=e.currency; f.category.value=e.categoryId
  f.date.value=e.date; f.time.value=e.time; f.note.value=e.note
  showCategoryField()
  form.querySelector('details').open=Boolean(e.note)
  $('#saveExpense').textContent='Save changes'
  $('#cancelEdit').hidden=false
  f.name.focus()
}
on($('#cancelEdit'),'click',resetEntry)
function notice(message) {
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
function showCategoryField() {
  $('#inlineCat').hidden=f.category.value !== '+'
  f.newCategory.required=!$('#inlineCat').hidden
}
for(const [name,color] of Object.entries(themes)) {
  const button=node('button',name)
  button.style.setProperty('--swatch',color)
  on(button,'click',()=>save(data=>{data.settings.theme=name}))
  $('#themes').append(button)
}
on($('#toggleTotals'),'click',()=>save(data=>{data.settings.totalsHidden=!data.settings.totalsHidden}))
function render() {
  document.documentElement.style.setProperty('--accent',themes[state.settings.theme])
  for(const button of $('#themes').children) button.setAttribute('aria-pressed',String(button.textContent===state.settings.theme))
  const hidden=state.settings.totalsHidden
  $('#toggleTotals').setAttribute('aria-label',hidden?'Show totals':'Hide totals')
  $('#toggleTotals').classList.toggle('masked',hidden)
  $('#monthTotals').hidden=hidden
  const selected=f.category.value
  f.category.replaceChildren(...state.categories.map(c=>new Option(categoryLabel(c),c.id)),new Option('＋ New category','+'))
  if ([...f.category.options].some(o=>o.value===selected)) f.category.value=selected
  showCategoryField()
  const enabled=state.settings.enabled, current=f.currency.value
  for(const select of [f.currency,$('#defaultCurrency')]) select.replaceChildren(...enabled.map(c=>new Option(c,c)))
  f.currency.value=enabled.includes(current)?current:state.settings.currency
  $('#defaultCurrency').value=state.settings.currency
  const available=currencies.filter(c=>!enabled.includes(c))
  const picker=$('#enableCurrency').elements.code, pending=picker.value
  picker.replaceChildren(...available.map(c=>new Option(c,c)))
  if(available.includes(pending)) picker.value=pending
  $('#enableCurrency').hidden=!available.length
  $('#reminder').hidden=Date.now()-(state.settings.lastExport ?? state.settings.created)<30*86400000
  renderRecords()
  $('#categories').replaceChildren(...state.categories.map(categoryRow))
}
const monthFormat=new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric',timeZone:'UTC'})
const openDays=new Map()
const dayFormat=new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'})
function dayGroup(date,expenses,names,searching,fullDay) {
  const details=node('details'), summary=node('summary'), heading=node('span')
  details.className='day-group'
  details.open=searching || (openDays.get(date) ?? date===localDate())
  heading.append(node('strong',dayFormat.format(new Date(date+'T00:00:00Z'))),
    node('small',fullDay.length+(fullDay.length===1?' expense':' expenses')))
  summary.append(heading)
  if(!state.settings.totalsHidden) {
    const amounts=node('span'); amounts.className='day-amounts'
    for(const [code,n] of [...currencyTotals(fullDay)].sort(([a],[b])=>a.localeCompare(b)))
      amounts.append(node('b',code+' '+decimal(n,code)))
    summary.append(amounts)
  }
  details.append(summary)
  for(const e of expenses) details.append(expenseRow(e,names.get(e.categoryId)))
  details.addEventListener('toggle',()=>{if(!searching && details.isConnected) openDays.set(date,details.open)})
  return details
}
function renderRecords() {
  if(!state) return
  const view=$('#viewBy').value, query=$('#search').value
  const {records,totals}=monthlyLedger(state.expenses,selectedMonth)
  $('#monthLabel').textContent=monthFormat.format(new Date(selectedMonth+'-01T00:00:00Z'))
  $('#prevMonth').disabled=selectedMonth==='0000-01'
  $('#nextMonth').disabled=selectedMonth==='9999-12'
  renderAnalytics(records,totals)
  if(!totals.size) totals.set(state.settings.currency,0n)
  $('#monthTotals').replaceChildren(...[...totals.keys()].sort().map(currency=>{
    const item=node('div')
    item.append(node('small',currency),node('strong',decimal(totals.get(currency),currency)))
    return item
  }))
  const groups=groupExpenses({expenses:records,categories:state.categories},view,query)
  const names=new Map(state.categories.map(c=>[c.id,categoryLabel(c)]))
  const searching=Boolean(query.trim())
  const fullDays=view==='day' && searching ? new Map(groupExpenses({expenses:records,categories:state.categories},'day')) : null
  const sections=groups.map(([key,expenses])=>{
    if(view==='day') return dayGroup(key,expenses,names,searching,fullDays?.get(key) ?? expenses)
    const section=node('section')
    if(view==='category') section.append(node('h3',names.get(expenses[0].categoryId)))
    for(const expense of expenses) section.append(expenseRow(expense,names.get(expense.categoryId)))
    return section
  })
  const visible=groups.reduce((total,[,items])=>total+items.length,0)
  $('#count').textContent=query.trim()?visible+' of '+records.length:String(visible)
  const empty=records.length?'No matching expenses.':'No expenses this month.'
  $('#records').replaceChildren(...(sections.length?sections:[node('p',empty)]))
}
function expenseRow(e,categoryName) {
  const row=node('div'), info=node('div'), actions=node('div')
  const value=e.currency+' '+decimal(e.amount,e.currency)
  row.className='row'; actions.className='expense-actions'
  info.append(node('strong',e.name),node('span',[e.date,e.time].filter(Boolean).join(' ')+' · '+categoryName))
  if(e.note) info.append(node('span',e.note))
  const del=node('button','Delete')
  del.setAttribute('aria-label','Delete '+e.name+' ('+value+', '+e.date+')')
  on(del,'click',async()=>{
    if(!confirm('Delete '+e.name+' ('+value+', '+e.date+')?')) return
    await save(data=>{data.expenses=data.expenses.filter(item=>item.id!==e.id)})
    notice('Expense deleted.')
  })
  const edit=node('button','Edit'), buttons=node('div')
  edit.className='edit-record'; buttons.className='row-buttons'
  edit.setAttribute('aria-label','Edit '+e.name)
  on(edit,'click',()=>editExpense(e))
  buttons.append(edit,del)
  actions.append(node('b',value),buttons); row.append(info,actions)
  return row
}
let chartCurrency=''
$('#chartCurrency').addEventListener('change',e=>{chartCurrency=e.target.value; renderRecords()})
function renderAnalytics(records,totals) {
  $('#analyticsMonth').textContent=$('#monthLabel').textContent
  $('#analyticsPrev').disabled=$('#prevMonth').disabled
  $('#analyticsNext').disabled=$('#nextMonth').disabled
  const codes=[...totals.keys()].sort()
  $('#analyticsEmpty').hidden=!!codes.length
  $('#breakdown').hidden=!codes.length
  $('#currencyFilter').hidden=codes.length<2
  if(!codes.length) return
  const code=codes.includes(chartCurrency)?chartCurrency:codes.includes(state.settings.currency)?state.settings.currency:codes[0]
  const select=$('#chartCurrency')
  select.replaceChildren(...codes.map(c=>new Option(c,c))); select.value=code
  const names=new Map(state.categories.map(c=>[c.id,categoryLabel(c)]))
  const slices=categoryBreakdown(records,code), stops=[], rows=[]
  const palette=['var(--accent)','#e19742','#6986c5','#c86582','#749658','#9276ac','#45a6a1','#a77750']
  let start=0
  for(const [index,slice] of slices.entries()){
    const color=palette[index] ?? 'hsl('+Math.round(index*137.508)%360+' 52% 48%)'
    const end=start+slice.percent
    stops.push(color+' '+start+'% '+end+'%'); start=end
    const row=node('li'), label=node('span',names.get(slice.categoryId)), value=node('span')
    row.style.setProperty('--slice',color)
    if(!state.settings.totalsHidden) value.append(node('b',code+' '+decimal(slice.amount,code)))
    const percent=slice.percent<0.1?'<0.1':String(Number(slice.percent.toFixed(1)))
    value.append(node('small',percent+'%'))
    row.append(label,value); rows.push(row)
  }
  $('#pie').style.background='conic-gradient('+stops.join(', ')+')'
  $('#categorySummary').replaceChildren(...rows)
  $('#chartTotal').textContent=state.settings.totalsHidden?code:'Total spent · '+code+' '+decimal(totals.get(code),code)
}
for(const [button,step] of [['#prevMonth',-1],['#nextMonth',1],['#analyticsPrev',-1],['#analyticsNext',1]]) {
  $(button).addEventListener('click',()=>{
    selectedMonth=shiftMonth(selectedMonth,step)
    renderRecords()
  })
}
$('#search').addEventListener('input',renderRecords)
$('#viewBy').addEventListener('change',renderRecords)
async function save(change) {state=await update(change); render()}
function categoryRow(c) {
  const row=node('div'), input=node('input'), emoji=node('input')
  const saveButton=node('button','Save'), del=node('button','Delete')
  row.className='cat'; input.value=c.name; emoji.value=c.emoji
  input.setAttribute('aria-label','Name for '+c.name)
  emoji.setAttribute('aria-label','Emoji for '+c.name)
  emoji.placeholder='🏷️'; emoji.maxLength=64
  row.append(input,emoji,saveButton,del)
  on(saveButton,'click',async()=>{
    if(!confirm('Save changes to '+c.name+'?')) return
    await save(data=>{
      const target=data.categories.find(item=>item.id===c.id)
      check(target,'Category no longer exists.')
      target.name=input.value.trim(); target.emoji=emoji.value.trim()
    })
  })
  on(del,'click',async()=>{
    const unused=data=>check(!data.expenses.some(e=>e.categoryId===c.id),'This category is in use. Edit those expenses before deleting it.')
    unused(state)
    if(!confirm('Delete '+c.name+'?')) return
    await save(data=>{unused(data); data.categories=data.categories.filter(item=>item.id!==c.id)})
  })
  return row
}
for(const btn of document.querySelectorAll('.tab')) on(btn,'click',()=>{
  for(const tab of document.querySelectorAll('.tab')){
    const active=tab===btn
    if(active) tab.setAttribute('aria-current','page'); else tab.removeAttribute('aria-current')
    $('#'+tab.dataset.page).hidden=!active
  }
})
on($('#enableCurrency'),'submit',async e=>{
  const code=e.target.elements.code.value
  await save(data=>{if(!data.settings.enabled.includes(code)) data.settings.enabled.push(code)})
})
f.category.onchange=showCategoryField
on(form,'submit',async()=>{
  const values=Object.fromEntries(new FormData(form)), original=editing
  const chosen=values.category==='+'?category(values.newCategory,values.newEmoji):null
  const record={version:2,id:original?.id ?? id(),name:values.name.trim(),
    amount:amount(values.amount.trim(),values.currency),currency:values.currency,
    categoryId:chosen?.id ?? values.category,date:values.date,time:values.time,note:values.note}
  if(original && !confirm('Save changes to '+original.name+'?')) return
  await save(data=>{
    if(chosen) data.categories.push(chosen)
    if(!original) {data.expenses.push(record); return}
    const index=data.expenses.findIndex(e=>e.id===original.id)
    check(JSON.stringify(data.expenses[index])===JSON.stringify(original),'Expense changed or was deleted. Reopen it to edit.')
    data.expenses[index]=record
  })
  selectedMonth=record.date.slice(0,7); resetEntry()
  f.category.value=record.categoryId; showCategoryField(); renderRecords()
  notice(original?'Changes saved.':'Expense saved.')
})
on($('#addCat'),'submit',async e=>{
  const fields=e.target.elements
  await save(data=>{data.categories.push(category(fields.name.value,fields.emoji.value))})
  e.target.reset()
})
on($('#defaultCurrency'),'change',async e=>{
  const code=e.target.value
  if(!confirm('Use '+code+' as your default currency?')) {render();return}
  await save(data=>{data.settings.currency=code}); if(!editing) f.currency.value=code
})
async function exportFile(json) {
  const now=Date.now(), snapshot=structuredClone(state)
  snapshot.settings.lastExport=now
  const file=new File([json?JSON.stringify(snapshot,null,2):csv(snapshot)],'recorder-'+localDate()+(json?'.json':'.csv'),{type:json?'application/json':'text/csv;charset=utf-8'})
  if(await deliver(file)) {
    await save(data=>{data.settings.lastExport=now}); notice('Export ready.')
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
    if(!confirm('Append '+(preview.expenses.length-state.expenses.length)+' expenses? Importing twice creates duplicates.')) return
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
  render(); resetEntry()
  if(!localStorage.getItem('recorder-persistence')){
    await navigator.storage?.persist?.(); localStorage.setItem('recorder-persistence','1')
  }
} catch(error){notice(error.message)}
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>notice('Offline setup failed. Reload while online to retry.'))
window.addEventListener('focus',async()=>{if(state) {state=await update(data=>data); render()}})
