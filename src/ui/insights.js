// The Insights view of Analytics: this month's projection, unusual categories and expenses that look
// recurring. Each card keeps to a few rows, so the view stays short.
import {formatMoney} from '../lib/accounts.js'
import {monthForecast,recurringSuggestions,unusualCategories} from '../lib/insights.js'

const $=s=>document.querySelector(s)
function element(tag,text,className) {
  const el=document.createElement(tag)
  if(text!==undefined) el.textContent=text
  if(className) el.className=className
  return el
}
const shown=3
const dismissedKey='recorder-recurring-dismissed'
const dismissed=()=>{try {return JSON.parse(localStorage.getItem(dismissedKey)) ?? []} catch {return []}}
const monthName=new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric',timeZone:'UTC'})
const shortDate=new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',timeZone:'UTC'})
const frequencyLabel={weekly:'Weekly',monthly:'Monthly',yearly:'Yearly'}
let showAll=false

// `options`: expenses, recurring, categories, categoryLabel(category), code, month ('YYYY-MM'), today, hide (mask amounts),
// onPick(categoryId) to show a category's spending, tick() for a haptic tick, and rerender().
export function renderInsights(options) {
  const {expenses,recurring,categories,categoryLabel,code,month,today,hide,onPick,tick,rerender}=options
  const money=value=>hide?code+' ••••':code+' '+formatMoney(value,code)
  const category=id=>categories.find(c=>c.id===id)
  const categoryName=id=>{const c=category(id); return c?categoryLabel(c):'Unknown'}
  const current=month===today.slice(0,7)

  // This month: spent so far, where it is heading and a typical month.
  const f=monthForecast(expenses,code,month,today)
  $('#forecastTitle').textContent=current?'This month':monthName.format(new Date(month+'-01T00:00:00Z'))
  const box=$('#forecast')
  if(!f) {
    box.replaceChildren(element('p','This month hasn’t started yet.','insight-empty'))
    for(const list of [$('#unusualList'),$('#regularList')]) list.replaceChildren()
    $('#regularMore').hidden=true
    return
  }
  const figure=(label,value,className)=>{const item=element('div',undefined,'forecast-figure'+(className?' '+className:'')); item.append(element('small',label),element('strong',value)); return item}
  const figures=element('div',undefined,'forecast-figures')
  figures.append(figure(f.complete?'Spent':'Spent so far',money(f.soFar),'main'))
  if(!f.complete) figures.append(figure('On pace for',money(f.projected)))
  figures.append(figure('Typical month',f.hasHistory?money(f.typical):'–'))
  const compare=f.complete?f.soFar:f.projected, gap=compare-f.typical
  const close=f.typical>0n && (gap<0n?-gap:gap)*20n<=f.typical
  const note=!f.hasHistory?'Typical month appears once there are earlier months to compare with.':
    hide?'\u00a0':close?(f.complete?'About a typical month.':'Heading for about a typical month.'):
    (f.complete?'':'Heading for ')+code+' '+formatMoney(gap<0n?-gap:gap,code)+(gap>0n?' above':' below')+' typical.'
  box.replaceChildren(figures,...(note?[element('p',note,'insight-note forecast-note'+(f.hasHistory && !close?(gap>0n?' above':' below'):''))]:[]))
  if(!f.complete) box.append(element('p','Day '+f.day+' of '+f.days+'.','insight-fine'))

  // Unusual: tap one to see that category's spending.
  const unusual=unusualCategories(expenses,code,month,today)
  const unusualRows=unusual.slice(0,shown).map(item=>{
    const row=element('li'), button=element('button',undefined,'insight-row')
    button.type='button'
    const times=item.times===null?'New this month':item.times.toFixed(1)+'× usual'
    const detail=hide || item.times===null?times:times+' · usual '+money(item.usual)
    const text=element('span',undefined,'insight-text')
    text.append(element('span',categoryName(item.categoryId),'insight-name'),element('small',detail))
    button.append(text,element('strong',money(item.amount)),element('span','›','insight-chevron'))
    button.setAttribute('aria-label',categoryName(item.categoryId)+', '+(hide?'':money(item.amount)+', ')+detail+'. Show its spending')
    button.addEventListener('click',()=>{tick(); onPick(item.categoryId)})
    row.append(button)
    return row
  })
  if(unusual.length>shown) unusualRows.push(element('li','And '+(unusual.length-shown)+' more, each a smaller amount.','insight-empty'))
  $('#unusualList').replaceChildren(...(unusualRows.length?unusualRows:[element('li',f.hasHistory?'Nothing unusual so far.':'Nothing to compare with yet.','insight-empty')]))

  // Looks recurring: × stops suggesting one, on this device.
  const regular=recurringSuggestions(expenses,recurring,code,today,dismissed())
  const visible=showAll?regular:regular.slice(0,shown)
  $('#regularList').replaceChildren(...(visible.length?visible.map(item=>{
    const row=element('li',undefined,'insight-row')
    const text=element('span',undefined,'insight-text')
    text.append(element('span',item.name,'insight-name'),element('small',frequencyLabel[item.frequency]+' · last '+shortDate.format(new Date(item.last+'T00:00:00Z'))))
    const remove=element('button','×','insight-dismiss')
    remove.type='button'; remove.setAttribute('aria-label','Stop suggesting '+item.name)
    remove.addEventListener('click',()=>{
      tick()
      localStorage.setItem(dismissedKey,JSON.stringify([...dismissed(),item.key]))
      rerender()
    })
    row.append(text,element('strong',money(item.typical)),remove)
    return row
  }):[element('li','No regular expenses found that aren’t already recurring.','insight-empty')]))
  const more=$('#regularMore')
  more.hidden=regular.length<=shown
  more.textContent=showAll?'Show fewer':'Show all '+regular.length
  more.onclick=()=>{tick(); showAll=!showAll; rerender()}
}
// Each card's ⓘ opens the sheet that explains its model.
for(const button of document.querySelectorAll('.info-button')) button.addEventListener('click',()=>$('#'+button.dataset.info).showModal())
