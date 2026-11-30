import {update} from '../db.js'
import {amount,category,check,currencies,decimal,id,initial,localDate} from '../lib/model.js'
import {csv,importCSV,restore} from '../lib/files.js'
import {groupExpenses,monthlyLedger,shiftMonth} from '../lib/ledger.js'
import {deliver} from './share.js'
const $ = selector=>document.querySelector(selector)
const form=$('#expense'), f=form.elements
let selectedMonth=localDate().slice(0,7)
let state, timer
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
function render() {
  const selected=f.category.value
  f.category.replaceChildren(...state.categories.map(c=>new Option(c.name,c.id)),new Option('＋ New category','+'))
  if ([...f.category.options].some(o=>o.value===selected)) f.category.value=selected
  showCategoryField()
  $('#defaultCurrency').value=state.settings.currency
  $('#reminder').hidden=Date.now()-(state.settings.lastExport ?? state.settings.created)<30*86400000
  renderRecords()
  $('#categories').replaceChildren(...state.categories.map(categoryRow))
}
const monthFormat=new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric',timeZone:'UTC'})
function renderRecords() {
  if(!state) return
  const view=$('#viewBy').value, query=$('#search').value
  const {records,totals}=monthlyLedger(state.expenses,selectedMonth)
  $('#monthLabel').textContent=monthFormat.format(new Date(selectedMonth+'-01T00:00:00Z'))
  $('#prevMonth').disabled=selectedMonth==='0000-01'
  $('#nextMonth').disabled=selectedMonth==='9999-12'
  if(!totals.size) totals.set(state.settings.currency,0n)
  $('#monthTotals').replaceChildren(...[...totals.keys()].sort().map(currency=>{
    const item=node('div')
    item.append(node('small',currency),node('strong',decimal(totals.get(currency),currency)))
    return item
  }))
  const groups=groupExpenses({expenses:records,categories:state.categories},view,query)
  const names=new Map(state.categories.map(c=>[c.id,c.name]))
  const sections=groups.map(([key,expenses])=>{
    const section=node('section')
    if(view==='category') section.append(node('h3',key))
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
  info.append(node('strong',e.name),node('span',e.date+' · '+categoryName))
  if(e.note) info.append(node('span',e.note))
  const del=node('button','Delete')
  del.setAttribute('aria-label','Delete '+e.name+' ('+value+', '+e.date+')')
  on(del,'click',async()=>{
    if(!confirm('Delete '+e.name+' ('+value+', '+e.date+')?')) return
    await save(data=>{data.expenses=data.expenses.filter(item=>item.id!==e.id)})
    notice('Expense deleted.')
  })
  actions.append(node('b',value),del); row.append(info,actions)
  return row
}
for(const [button,step] of [['#prevMonth',-1],['#nextMonth',1]]) {
  $(button).addEventListener('click',()=>{
    selectedMonth=shiftMonth(selectedMonth,step)
    renderRecords()
  })
}
$('#search').addEventListener('input',renderRecords)
$('#viewBy').addEventListener('change',renderRecords)
async function save(change) {state=await update(change); render()}
function categoryRow(c) {
  const row=node('div'), input=node('input'), rename=node('button','Rename'), del=node('button','Delete')
  row.className='cat'; input.value=c.name; input.setAttribute('aria-label','Rename '+c.name)
  row.append(input,rename,del)
  const replacement=node('select')
  replacement.setAttribute('aria-label','Replacement for '+c.name)
  replacement.append(new Option('Move expenses to…',''),...state.categories.filter(item=>item.id!==c.id).map(item=>new Option(item.name,item.id)))
  if(state.expenses.some(e=>e.categoryId===c.id)) row.append(replacement)
  on(rename,'click',async()=>{
    if(!confirm('Rename '+c.name+' to '+input.value.trim()+'?')) return
    await save(data=>{data.categories.find(item=>item.id===c.id).name=input.value.trim()})
  })
  on(del,'click',async()=>{
    if(!confirm('Delete '+c.name+'? Expenses using it will move to the selected replacement.')) return
    await save(data=>{
      for(const e of data.expenses.filter(e=>e.categoryId===c.id)){
        check(replacement.value,'Select a replacement category first.'); e.categoryId=replacement.value
      }
      data.categories=data.categories.filter(item=>item.id!==c.id)
    })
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
for(const select of [f.currency,$('#defaultCurrency')]) select.replaceChildren(...currencies.map(c=>new Option(c,c)))
f.category.onchange=showCategoryField
on(form,'submit',async()=>{
  const values=Object.fromEntries(new FormData(form))
  const chosen=values.category==='+'?category(values.newCategory):null
  await save(data=>{
    if(chosen) data.categories.push(chosen)
    data.expenses.push({version:1,id:id(),name:values.name.trim(),amount:amount(values.amount.trim(),values.currency),currency:values.currency,
      categoryId:chosen?.id ?? values.category,date:values.date,note:values.note})
  })
  f.category.value=chosen?.id ?? values.category; showCategoryField()
  f.name.value=f.amount.value=f.note.value=f.newCategory.value=''
  f.currency.value=state.settings.currency; f.date.value=localDate(); form.querySelector('details').open=false
  notice('Expense saved.')
})
on($('#addCat'),'submit',async e=>{
  const input=e.target.elements.name
  await save(data=>{data.categories.push(category(input.value))}); input.value=''
})
on($('#defaultCurrency'),'change',async e=>{
  const code=e.target.value
  if(!confirm('Use '+code+' as your default currency?')) {render();return}
  await save(data=>{data.settings.currency=code}); f.currency.value=code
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
    await save(()=>backup); f.currency.value=state.settings.currency
  } else {
    const preview=importCSV(state,text)
    if(!confirm('Append '+(preview.expenses.length-state.expenses.length)+' expenses? Importing twice creates duplicates.')) return
    await save(data=>importCSV(data,text))
  }
  notice('Import complete.')
})
on($('#clear'),'click',async()=>{
  if(!confirm('Erase every expense, custom category and setting on this device?')) return
  await save(()=>initial()); f.currency.value=state.settings.currency; notice('Data cleared.')
})
try {
  state=await update(data=>data)
  f.currency.value=state.settings.currency; f.date.value=localDate(); render()
  if(!localStorage.getItem('recorder-persistence')){
    await navigator.storage?.persist?.(); localStorage.setItem('recorder-persistence','1')
  }
} catch(error){notice(error.message)}
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>notice('Offline setup failed. Reload while online to retry.'))
window.addEventListener('focus',async()=>{if(state) {state=await update(data=>data); render()}})
