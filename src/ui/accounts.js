import {amount,check,decimal,id,localDate} from '../lib/model.js'
import {balances,balanceText} from '../lib/accounts.js'

const $=s=>document.querySelector(s)
function element(tag,text) {
  const el=document.createElement(tag)
  if(text!==undefined) el.textContent=text
  return el
}
const choices=items=>items.map(a=>[a.id,a.name+' · '+a.currency])
function field(label,name,value,options,type='text') {
  const wrapper=element('label',label), input=element(options?'select':'input')
  input.name=name; input.required=true
  if(options) input.replaceChildren(...options.map(([key,text])=>new Option(text,key)))
  else if(type==='money') input.inputMode='decimal'
  else input.type=type
  if(value!=null) input.value=value
  wrapper.append(input); $('#accountFields').append(wrapper)
  return input
}
function item(title,detail,action) {
  const button=element('button')
  button.type='button'; button.className='account-item'
  button.append(element('span',title),element('small',detail))
  button.onclick=action
  return button
}

export function accountsScreen(read,save) {
  const dialog=$('#accountDialog'),form=$('#accountForm'),controls=form.elements
  let kind,original
  function open(key,record=null) {
    const data=read()
    kind=key; original=record
    $('#accountFields').replaceChildren(); $('#accountError').textContent=''
    $('#removeAccountItem').hidden=!record
    const title={accounts:'account',goals:'savings goal',transfers:'transfer',deposits:'deposit'}[key]
    $('#accountTitle').textContent=(record?'Edit ':'New ')+title
    if(key==='accounts') {
      field('Account name','label',record?.name)
      const currency=field('Currency','currency',record?.currency ?? data.settings.currency,data.settings.enabled.map(c=>[c,c]))
      currency.disabled=Boolean(record)
      field('Opening balance','opening',record?balanceText(BigInt(record.opening),record.currency).split(' ')[1]:'0',null,'money')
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
      field('Receiving account','account',record?.accountId,choices(data.accounts))
      field('Amount','amount',record?decimal(record.amount,data.accounts.find(a=>a.id===record.accountId).currency):'',null,'money')
      field('Source','source',record?.source)
      field('Date','date',record?.date ?? localDate(),null,'date')
    } else if(key==='goals') {
      field('Goal name','label',record?.name)
      const available=data.accounts.filter(a=>!data.goals.some(g=>g.id!==record?.id && g.accountId===a.id))
      field('Savings account','account',record?.accountId,choices(available))
      field('Target amount','target',record?decimal(record.target,data.accounts.find(a=>a.id===record.accountId).currency):'',null,'money')
    } else {
      const sources=data.accounts.filter(a=>data.accounts.some(b=>b.id!==a.id && b.currency===a.currency))
      const from=field('From account','from',record?.from,choices(sources))
      const to=field('To account','to',null,[])
      function destinations() {
        const currency=data.accounts.find(a=>a.id===from.value)?.currency
        to.replaceChildren(...choices(data.accounts.filter(a=>a.id!==from.value && a.currency===currency)).map(([key,text])=>new Option(text,key)))
      }
      destinations(); from.onchange=destinations
      if(record) to.value=record.to
      field('Amount','amount',record?decimal(record.amount,data.accounts.find(a=>a.id===record.from).currency):'',null,'money')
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
  async function submit(remove) {
    try {
      if(original && !confirm((remove?'Delete':'Save changes to')+' this '+({accounts:'account',goals:'goal',transfers:'transfer',deposits:'deposit'}[kind])+'?')) return
      const key=kind,prior=original,next=remove?null:build(read())
      await save(data=>{
        const list=data[key], index=prior?list.findIndex(r=>r.id===prior.id):-1
        if(prior) check(JSON.stringify(list[index])===JSON.stringify(prior),'This record changed. Reopen it to continue.')
        if(remove && key==='accounts') check(!data.expenses.some(e=>e.accountId===prior.id) && !data.deposits.some(d=>d.accountId===prior.id) && !data.goals.some(g=>g.accountId===prior.id) && !data.transfers.some(t=>t.from===prior.id || t.to===prior.id),'This account is linked to deposits, expenses, goals or transfers.')
        if(remove) list.splice(index,1)
        else if(prior) list[index]=next
        else list.push(next)
      })
      dialog.close()
    } catch(error) {$('#accountError').textContent=error.message}
  }
  form.onsubmit=e=>{e.preventDefault();submit(false)}
  $('#removeAccountItem').onclick=()=>submit(true)
  $('#cancelAccount').onclick=()=>dialog.close()
  $('#newAccount').onclick=()=>open('accounts')
  $('#newGoal').onclick=()=>open('goals')
  $('#newDeposit').onclick=()=>open('deposits')
  $('#newTransfer').onclick=()=>open('transfers')
  return function renderAccounts() {
    const data=read(), totals=balances(data), byId=new Map(data.accounts.map(a=>[a.id,a]))
    const canTransfer=data.accounts.some(a=>data.accounts.some(b=>a.id!==b.id && a.currency===b.currency))
    $('#newDeposit').disabled=!data.accounts.length
    $('#newTransfer').disabled=!canTransfer
    $('#newGoal').disabled=data.accounts.length===data.goals.length
    const list=(selector,items,empty)=>$(selector).replaceChildren(...(items.length?items:[element('p',empty)]))
    list('#accountList',data.accounts.map(a=>item(a.name,balanceText(totals.get(a.id),a.currency),()=>open('accounts',a))),'Add an account with its current balance to get started.')
    list('#goalList',data.goals.map(g=>{
      const a=byId.get(g.accountId),current=totals.get(a.id)
      const button=item(g.name,a.name+' · '+balanceText(current,a.currency)+' of '+balanceText(BigInt(g.target),a.currency),()=>open('goals',g))
      const progress=element('progress');progress.max=g.target;progress.value=Math.max(0,Number(current));progress.setAttribute('aria-label',g.name)
      button.append(progress);return button
    }),'Link a goal to a dedicated savings account to track its balance against a target.')
    const activity=[...data.transfers,...data.deposits].reverse().sort((a,b)=>b.date.localeCompare(a.date))
    list('#transferList',activity.map(record=>{
      if(record.accountId) {
        const a=byId.get(record.accountId)
        return item('+'+balanceText(BigInt(record.amount),a.currency),record.date+' · '+record.source+' → '+a.name,()=>open('deposits',record))
      }
      const from=byId.get(record.from),to=byId.get(record.to)
      return item(from.name+' → '+to.name,record.date+' · '+balanceText(BigInt(record.amount),from.currency),()=>open('transfers',record))
    }),'Deposits and transfers will appear here.')
  }
}
