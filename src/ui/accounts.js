import {amount,check,decimal,id,localDate} from '../lib/model.js'
import {balances,balanceText,canTransfer} from '../lib/accounts.js'

const $=s=>document.querySelector(s)
function element(tag,text) {
  const el=document.createElement(tag)
  if(text!==undefined) el.textContent=text
  return el
}
const choices=items=>items.map(a=>[a.id,a.name+' · '+a.currency])
function field(label,name,value,options,type='text',parent=$('#accountFields')) {
  const wrapper=element('label',label), input=element(options?'select':'input')
  input.name=name; input.required=true
  if(options) input.replaceChildren(...options.map(([key,text])=>new Option(text,key)))
  else input.type=type
  if(value!=null) input.value=value
  wrapper.append(input); parent.append(wrapper)
  return input
}
// Two fields side by side, like "Paid with" and "From account" in the expense form.
function pair() {
  const row=element('div'); row.className='expense-account'
  $('#accountFields').append(row); return row
}
// Amount with its currency beside it, like the expense form. `currency` is a select or a fixed code.
function moneyField(label,name,value,currency) {
  const wrapper=element('label',label), box=element('div'), input=element('input')
  box.className='money-input'
  input.name=name; input.required=true; input.inputMode='decimal'; input.placeholder='0.00'; input.autocomplete='off'
  if(value!=null) input.value=value
  const code=typeof currency==='string'?element('span',currency):currency
  if(typeof currency==='string') code.className='money-code'
  box.append(input,code); wrapper.append(box); $('#accountFields').append(wrapper)
  return code
}
const currencyOf=(data,accountId)=>data.accounts.find(a=>a.id===accountId)?.currency ?? ''
function item(title,detail,action) {
  const button=element('button')
  button.type='button'; button.className='account-item'
  button.append(element('span',title),element('small',detail))
  button.onclick=action
  return button
}

const titles={accounts:'account',goals:'savings goal',transfers:'transfer',deposits:'money in'}
// Switch between adding an expense, money in or a transfer. `choose` receives 'expense', 'deposit' or 'transfer'.
export function kindSwitch(container,data,active,choose) {
  const options=[['expense','Expense',true],['deposit','Money in',data.accounts.length>0],['transfer','Transfer',canTransfer(data)]]
  container.hidden=!data.accounts.length
  container.replaceChildren(...options.map(([key,label,enabled])=>{
    const button=element('button',label)
    button.type='button'; button.disabled=!enabled; button.dataset.kind=key
    button.setAttribute('aria-pressed',String(key===active))
    button.onclick=()=>{if(key!==active) choose(key)}
    return button
  }))
}

export function accountsScreen(read,save,addExpense) {
  const dialog=$('#accountDialog'),form=$('#accountForm'),controls=form.elements
  let kind,original
  function open(key,record=null) {
    const data=read()
    kind=key; original=record
    $('#accountFields').replaceChildren(); $('#accountError').textContent=''
    $('#removeAccountItem').hidden=!record
    $('#accountTitle').textContent=(record?'Edit ':'New ')+titles[key]
    const switcher=$('#accountKinds')
    if(record || !['deposits','transfers'].includes(key)) switcher.hidden=true
    else kindSwitch(switcher,data,key.slice(0,-1),next=>{
      if(next==='expense') {dialog.close(); addExpense()}
      else open(next+'s')
    })
    $('#saveAccount').textContent=record?'Save changes':'Save '+titles[key]
    if(key==='accounts') {
      field('Account name','label',record?.name)
      const currency=element('select')
      currency.name='currency'; currency.setAttribute('aria-label','Account currency')
      currency.replaceChildren(...data.settings.enabled.map(c=>new Option(c,c)))
      currency.value=record?.currency ?? data.settings.currency
      currency.disabled=Boolean(record)
      moneyField('Opening balance','opening',record?balanceText(BigInt(record.opening),record.currency).split(' ')[1]:'0',currency)
      const group=element('fieldset'); group.append(element('legend','Default account for'))
      for(const p of data.paymentTypes) {
        const label=element('label'),box=element('input')
        box.type='checkbox'; box.name='payment'; box.value=p.id
        box.checked=record?.paymentIds.includes(p.id) ?? false
        box.disabled=data.accounts.some(a=>a.id!==record?.id && a.paymentIds.includes(p.id))
        label.append(box,document.createTextNode(p.name));group.append(label)
      }
      $('#accountFields').append(group)
    } else if(key==='deposits') {
      field('Source','source',record?.source).placeholder='Where did it come from?'
      const code=moneyField('Amount','amount',record?decimal(record.amount,currencyOf(data,record.accountId)):'','')
      const account=field('Receiving account','account',record?.accountId,choices(data.accounts))
      const sync=()=>code.textContent=currencyOf(data,account.value)
      sync(); account.onchange=sync
      field('Date','date',record?.date ?? localDate(),null,'date')
    } else if(key==='goals') {
      field('Goal name','label',record?.name)
      const code=moneyField('Target amount','target',record?decimal(record.target,currencyOf(data,record.accountId)):'','')
      const available=data.accounts.filter(a=>!data.goals.some(g=>g.id!==record?.id && g.accountId===a.id))
      const account=field('Savings account','account',record?.accountId,choices(available))
      const sync=()=>code.textContent=currencyOf(data,account.value)
      sync(); account.onchange=sync
    } else {
      const code=moneyField('Amount','amount',record?decimal(record.amount,currencyOf(data,record.from)):'','')
      const row=pair()
      const sources=data.accounts.filter(a=>data.accounts.some(b=>b.id!==a.id && b.currency===a.currency))
      const from=field('From account','from',record?.from,choices(sources),'text',row)
      const to=field('To account','to',null,[],'text',row)
      function destinations() {
        const currency=currencyOf(data,from.value)
        to.replaceChildren(...choices(data.accounts.filter(a=>a.id!==from.value && a.currency===currency)).map(([key,text])=>new Option(text,key)))
        code.textContent=currency
      }
      destinations(); from.onchange=destinations
      if(record) to.value=record.to
      field('Date','date',record?.date ?? localDate(),null,'date')
    }
    dialog.showModal()
  }
  function build(data) {
    const value=name=>controls.namedItem(name).value.trim()
    const base={version:1,id:original?.id ?? id()}
    if(kind==='accounts') {
      const raw=value('opening'),currency=value('currency')
      const magnitude=raw.replace(/^-/,'')
      const opening= /^0+(?:\.0+)?$/.test(magnitude)?0:amount(magnitude,currency)*(raw.startsWith('-')?-1:1)
      return {...base,name:value('label'),currency,opening,paymentIds:new FormData(form).getAll('payment')}
    }
    const accountId=value(kind==='transfers'?'from':'account')
    const account=data.accounts.find(a=>a.id===accountId)
    check(account,'Account no longer exists.')
    if(kind==='deposits') return {...base,accountId,source:value('source'),amount:amount(value('amount'),account.currency),date:value('date')}
    if(kind==='goals') return {...base,name:value('label'),accountId,target:amount(value('target'),account.currency)}
    return {...base,from:accountId,to:value('to'),amount:amount(value('amount'),account.currency),date:value('date')}
  }
  async function store(key,prior,next) {
    const remove=next===null
    await save(data=>{
      const list=data[key], index=prior?list.findIndex(r=>r.id===prior.id):-1
      if(prior) check(JSON.stringify(list[index])===JSON.stringify(prior),'This record changed. Reopen it to continue.')
      if(remove && key==='accounts') check(!data.expenses.some(e=>e.accountId===prior.id) && !data.deposits.some(d=>d.accountId===prior.id) && !data.goals.some(g=>g.accountId===prior.id) && !data.transfers.some(t=>t.from===prior.id || t.to===prior.id),'This account is linked to money in, expenses, goals or transfers.')
      if(remove) list.splice(index,1)
      else if(prior) list[index]=next
      else list.push(next)
    })
  }
  async function submit(remove) {
    try {
      if(original && !confirm((remove?'Delete':'Save changes to')+' this '+titles[kind]+'?')) return
      await store(kind,original,remove?null:build(read()))
      dialog.close()
    } catch(error) {$('#accountError').textContent=error.message}
  }
  // Delete money in or a transfer from the Ledger. Returns true when deleted.
  async function remove(key,record) {
    if(!confirm('Delete this '+titles[key]+'?')) return false
    await store(key,record,null)
    return true
  }
  form.onsubmit=e=>{e.preventDefault();submit(false)}
  $('#removeAccountItem').onclick=()=>submit(true)
  $('#cancelAccount').onclick=()=>dialog.close()
  $('#newAccount').onclick=()=>open('accounts')
  $('#newGoal').onclick=()=>open('goals')
  function render() {
    const data=read(), totals=balances(data), byId=new Map(data.accounts.map(a=>[a.id,a]))
    $('#newGoal').disabled=data.accounts.length===data.goals.length
    const list=(selector,items,empty)=>$(selector).replaceChildren(...(items.length?items:[element('p',empty)]))
    list('#accountList',data.accounts.map(a=>item(a.name,balanceText(totals.get(a.id),a.currency),()=>open('accounts',a))),'Add an account with its current balance to get started.')
    list('#goalList',data.goals.map(g=>{
      const a=byId.get(g.accountId),current=totals.get(a.id)
      const button=item(g.name,a.name+' · '+balanceText(current,a.currency)+' of '+balanceText(BigInt(g.target),a.currency),()=>open('goals',g))
      const progress=element('progress');progress.max=g.target;progress.value=Math.max(0,Number(current));progress.setAttribute('aria-label',g.name)
      button.append(progress);return button
    }),'Link a goal to a dedicated savings account to track its balance against a target.')
  }
  return {render,open,remove}
}
