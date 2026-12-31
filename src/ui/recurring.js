// The Due card at the top of the Ledger and the Recurring sheet in Settings.
import {amount,check,decimal,localDate} from '../lib/model.js'
import {formatMoney} from '../lib/accounts.js'
import {dueItems,frequencies,settle} from '../lib/recurring.js'

const $=s=>document.querySelector(s)
function element(tag,text,className) {
  const el=document.createElement(tag)
  if(text!==undefined) el.textContent=text
  if(className) el.className=className
  return el
}
const kindLabels={expense:'Expense',deposit:'Money in',transfer:'Transfer'}
const dateFormat=new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const showDate=date=>dateFormat.format(new Date(date+'T00:00:00Z'))

export function recurringUI(read,save,notice,tick=()=>{}) {
  const accountOf=(data,accountId)=>data.accounts.find(a=>a.id===accountId)
  // The currency of what is sent (or spent), and for transfers between currencies, of what is received.
  function currencies(data,rule) {
    const e=rule.entry
    if(rule.kind==='expense') return [e.currency,null]
    if(rule.kind==='deposit') return [accountOf(data,e.accountId).currency,null]
    const from=accountOf(data,e.from).currency, to=accountOf(data,e.to).currency
    return [from,from===to?null:to]
  }
  function title(data,rule) {
    const e=rule.entry
    return rule.kind==='expense'?e.name:rule.kind==='deposit'?e.source:accountOf(data,e.from).name+' → '+accountOf(data,e.to).name
  }
  // Amount boxes for a rule: one, or two for a transfer between currencies.
  function amountFields(data,rule,parent) {
    const [sent,received]=currencies(data,rule), inputs=[]
    for(const [currency,value,label] of [[sent,rule.entry.amount,received?'Sent':'Amount'],[received,rule.entry.received,'Received']]) {
      if(!currency) continue
      const wrapper=element('label',label), box=element('div',undefined,'money-input'), input=element('input')
      input.inputMode='decimal'; input.required=true; input.autocomplete='off'; input.value=decimal(value,currency)
      box.append(input,element('span',currency,'money-code')); wrapper.append(box); parent.append(wrapper)
      inputs.push(()=>amount(input.value.trim(),currency))
    }
    return ()=>inputs.map(read=>read())
  }
  async function act(rule,date,add,values) {
    try {
      if(add) tick()
      await save(data=>settle(data,rule.id,date,add,...(values ?? [])))
      notice(add?kindLabels[rule.kind]+' added.':'Skipped '+showDate(date)+'.')
    } catch(error) {notice(error.message)}
  }
  function renderDue() {
    const data=read(), list=$('#dueList'), items=dueItems(data,localDate())
    const first=new Map()
    for(const item of items) if(!first.has(item.rule.id)) first.set(item.rule.id,{...item,count:0})
    for(const item of items) first.get(item.rule.id).count++
    // Closed, the card is one line: the item and its amount, or how many are due and their names.
    // The Ledger hides it when nothing is due and during a search.
    const only=first.size===1?[...first.values()][0].rule:null, names=[...first.values()].map(({rule})=>title(data,rule))
    $('#dueWhat').textContent=only?names[0]:names.join(', ')
    $('#dueSum').textContent=only?(data.settings.totalsHidden?'••••':currencies(data,only)[0]+' '+formatMoney(only.entry.amount,currencies(data,only)[0])):first.size+' items'
    $('#dueCard').classList.toggle('single',first.size===1)
    if(!first.size) $('#dueCard').open=false
    list.replaceChildren(...[...first.values()].map(({rule,date,count})=>{
      const row=element('div',undefined,'due-item'), head=element('div',undefined,'due-head'), fields=element('div',undefined,'due-fields')
      const meta=[kindLabels[rule.kind],frequencies[rule.frequency],showDate(date),count>1?(count-1)+' more due':null].filter(Boolean).join(' · ')
      head.append(element('span',title(data,rule)),element('small',meta))
      const values=amountFields(data,rule,fields)
      const buttons=element('div',undefined,'due-buttons'), add=element('button','Add','primary'), skip=element('button','Skip')
      add.type=skip.type='button'
      add.onclick=()=>{try {act(rule,date,true,values())} catch(error) {notice(error.message)}}
      skip.onclick=()=>act(rule,date,false)
      buttons.append(skip,add); row.append(head,fields,buttons)
      return row
    }))
  }
  function ruleRow(data,rule) {
    const box=element('details',undefined,'rule edit-row'), summary=element('summary'), form=element('form',undefined,'rule-form')
    const [currency]=currencies(data,rule)
    const text=element('span'), mark=element('span',{expense:'🧾',deposit:'💰',transfer:'🔄'}[rule.kind],'row-mark')
    mark.setAttribute('aria-hidden','true')
    text.append(element('span',title(data,rule)),
      element('small',[kindLabels[rule.kind],frequencies[rule.frequency],rule.paused?'Paused':'Next '+showDate(rule.next),currency+' '+formatMoney(rule.entry.amount,currency)].join(' · ')))
    summary.append(mark,text,element('span'))
    const repeat=element('select'), next=element('input'), paused=element('input'), pausedLabel=element('label',undefined,'archive-toggle')
    repeat.replaceChildren(...Object.entries(frequencies).map(([key,text])=>new Option(text,key))); repeat.value=rule.frequency
    next.type='date'; next.required=true; next.value=rule.next
    paused.type='checkbox'; paused.setAttribute('switch',''); paused.checked=rule.paused
    const when=element('div',undefined,'when'), repeatLabel=element('label','Repeat'), nextLabel=element('label','Next date')
    repeatLabel.append(repeat); nextLabel.append(next); when.append(repeatLabel,nextLabel)
    form.append(when)
    const values=amountFields(data,rule,form)
    const pausedText=element('span','Paused'); pausedText.append(element('small','Don’t show it as due.'))
    pausedLabel.className='toggle-row toggle-card'; pausedLabel.append(pausedText,paused)
    const buttons=element('div',undefined,'edit-buttons'), remove=element('button','Delete','sheet-delete'), store=element('button','Save','primary')
    remove.type='button'
    buttons.append(remove,store); form.append(pausedLabel,buttons)
    form.onsubmit=async event=>{
      event.preventDefault()
      try {
        const [sent,received]=values()
        tick()
        if(!confirm('Save changes to '+title(data,rule)+'?')) return
        await save(latest=>{
          const target=latest.recurring.find(r=>r.id===rule.id)
          check(target && JSON.stringify(target)===JSON.stringify(rule),'This item changed. Reopen it to continue.')
          check(next.value>target.start,'The next date must be after '+showDate(target.start)+', when it started.')
          target.frequency=repeat.value; target.next=next.value; target.paused=paused.checked
          target.entry.amount=sent
          if(rule.kind==='transfer') target.entry.received=received ?? sent
        })
        notice('Recurring item saved.')
      } catch(error) {notice(error.message)}
    }
    remove.onclick=async()=>{
      if(!confirm('Delete the recurring item '+title(data,rule)+'? Entries it already added stay in the Ledger.')) return
      await save(latest=>{latest.recurring=latest.recurring.filter(r=>r.id!==rule.id)})
      notice('Recurring item deleted.')
    }
    box.append(summary,form)
    return box
  }
  function renderList() {
    const data=read(), open=new Set([...document.querySelectorAll('#recurringList details[open]')].map(d=>d.dataset.id))
    $('#recurringEmpty').hidden=data.recurring.length>0
    $('#recurringList').replaceChildren(...data.recurring.map(rule=>{
      const row=ruleRow(data,rule); row.dataset.id=rule.id; row.open=open.has(rule.id); return row
    }))
    const active=data.recurring.filter(r=>!r.paused).length
    $('#sumRecurring').textContent=data.recurring.length?active+' active'+(active<data.recurring.length?' · '+(data.recurring.length-active)+' paused':''):'None'
  }
  return {renderDue,renderList}
}
