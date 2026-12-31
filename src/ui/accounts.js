import {amount,check,decimal,id,localDate} from '../lib/model.js'
import {frequencies,ruleFrom,rulesUsingAccount} from '../lib/recurring.js'
import {dayHeading} from '../lib/dates.js'
import {sameRecord} from './same.js'
import {glide} from './glide.js'
import {isConverted,original as storedRecord} from '../lib/rates.js'
import {enter} from './motion.js'
import {keypad} from './keypad.js'
import {updateIntervals,accountHistory,accountInUse,accountTotals,accountTypes,activeAccounts,balanceFix,balances,balanceText,canTransfer,firstActiveMonth,formatMoney,investmentPerformance,monthFlow,monthsBetween,netWorth,netWorthSeries,portfolioSummary,transferRate,valuationsDue} from '../lib/accounts.js'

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
// Date and time side by side, like the expense form. New records default to now; the time is optional.
const clock=()=>{const now=new Date(); return [now.getHours(),now.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':')}
function when(record) {
  const row=element('div'); row.className='when'
  $('#accountFields').append(row)
  field('Date','date',record?.date ?? localDate(),null,'date',row)
  field('Time','time',record?record.time ?? '':clock(),null,'time',row).required=false
}
// New money in and transfers can repeat; existing ones are changed in Settings › Recurring.
function repeatField(record) {
  if(!record) field('Repeat','repeat','',[['','Never'],...Object.entries(frequencies)]).required=false
}
// Two fields side by side, like "Paid with" and "From account" in the expense form.
function pair() {
  const row=element('div'); row.className='expense-account'
  $('#accountFields').append(row); return row
}
// Amount with its currency beside it, like the expense form. `currency` is a select or a fixed code.
// `signed` adds a ± button, because the iPhone decimal keypad has no minus key.
function moneyField(label,name,value,currency,signed=false) {
  const wrapper=element('label',label), box=element('div'), input=element('input')
  box.className='money-input'
  input.name=name; input.required=true; input.inputMode='decimal'; input.placeholder='0.00'; input.autocomplete='off'
  if(value!=null) input.value=value
  const code=typeof currency==='string'?element('span',currency):currency
  if(typeof currency==='string') code.className='money-code'
  if(signed) box.append(signToggle(input))
  box.append(input,code); wrapper.append(box); $('#accountFields').append(wrapper)
  return code
}
function signToggle(input) {
  const button=element('button','±')
  button.type='button'; button.className='sign-toggle'
  const sync=()=>{
    const negative=input.value.trim().startsWith('-')
    button.setAttribute('aria-pressed',String(negative))
    button.setAttribute('aria-label',negative?'Negative amount. Tap to make it positive':'Positive amount. Tap to make it negative')
  }
  button.onclick=()=>{
    const value=input.value.trim()
    input.value=value.startsWith('-')?value.slice(1):'-'+value
    sync(); input.focus()
  }
  input.addEventListener('input',sync); sync()
  return button
}
const currencyOf=(data,accountId)=>data.accounts.find(a=>a.id===accountId)?.currency ?? ''
function item(title,detail,action) {
  const button=element('button')
  button.type='button'; button.className='account-item'
  button.append(element('span',title),element('small',detail))
  button.onclick=action
  return button
}
// An account row: icon, name and type on the left, balance on the right.
// An account row: icon, name and type on the left; currency tag, amount and any tags on the right.
function accountRow(account,value,action,tags=[]) {
  const button=element('button'), info=element('span'), [type,icon]=accountTypes[account.type]
  button.type='button'; button.className='account-row'
  info.append(element('span',account.name),element('small',type))
  const iconEl=element('span',icon); iconEl.className='account-icon'; iconEl.setAttribute('aria-hidden','true')
  button.append(iconEl,info,amountBlock((isConverted(account)?'≈ ':'')+account.currency,value,tags))
  button.onclick=action
  return button
}
function amountBlock(currency,value,tags=[]) {
  const block=element('span'), figure=element('span'), tag=element('small',currency)
  block.className='row-amount'; figure.className='row-figure'; tag.className='currency-tag'
  figure.append(tag,element('b',value)); block.append(figure)
  if(tags.length) {const line=element('span'); line.className='row-tags'; line.append(...tags); block.append(line)}
  return block
}
// Green or red pill for an investment's gain, e.g. "+12.0%". Nothing when nothing is invested.
function gainPill(percent) {
  if(percent===null) return null
  const pill=element('span',(percent>0?'+':'')+percent.toFixed(1)+'%')
  pill.className='gain-pill '+(percent>0?'up':percent<0?'down':'flat')
  return pill
}
function dueTag() {const tag=element('span','Update due'); tag.className='due-tag'; return tag}
// Accepts an optional leading minus, for opening balances, credit cards and balance fixes. Zero gives 0.
function signedAmount(raw,currency) {
  const magnitude=raw.replace(/^-/,'')
  return /^0+(?:\.0+)?$/.test(magnitude)?0:amount(magnitude,currency)*(raw.startsWith('-')?-1:1)
}
// "1 MYR = 0.2986 SGD · 1 SGD = 3.3490 MYR", from the amounts sent and received.
export function rateText(sent,fromCurrency,received,toCurrency) {
  const rate=transferRate(sent,fromCurrency,received,toCurrency), show=n=>n.toLocaleString('en',{minimumFractionDigits:4,maximumFractionDigits:4})
  return '1 '+fromCurrency+' = '+show(rate)+' '+toCurrency+' · 1 '+toCurrency+' = '+show(1/rate)+' '+fromCurrency
}
const plain=(value,currency)=>balanceText(value,currency).split(' ')[1]

const titles={accounts:'account',goals:'savings goal',transfers:'transfer',deposits:'money in',adjustments:'balance fix'}
// Switch between adding an expense, money in or a transfer. `choose` receives 'expense', 'deposit' or 'transfer'.
// The kind picked last, so the next switch (maybe in the other sheet) slides from it.
let pickedFrom=null
export function kindSwitch(container,data,active,choose) {
  const usable=activeAccounts(data).length>0
  const options=[['expense','Expense',true],['deposit','Money in',usable],['transfer','Transfer',canTransfer(data)]]
  container.hidden=!usable
  container.replaceChildren(...options.map(([key,label,enabled])=>{
    const button=element('button',label)
    button.type='button'; button.disabled=!enabled; button.dataset.kind=key
    button.setAttribute('aria-pressed',String(key===active))
    button.onclick=()=>{if(key!==active) {pickedFrom=active; choose(key)}}
    return button
  }))
  const from=pickedFrom && container.querySelector('[data-kind="'+pickedFrom+'"]')
  pickedFrom=null
  glide(container,from)
}

// `app` gives: tick(), addExpense(), editExpense(expense).
export function accountsScreen(read,save,app) {
  const dialog=$('#accountDialog'),form=$('#accountForm'),controls=form.elements
  // Money in and transfers are keyed on the keypad, like expenses; other forms keep the keyboard.
  const pad=keypad($('#accountKeypad'),{tick:app.tick,record:false})
  const keyedKinds=['deposits','transfers']
  // The amount as a large card above the keypad. `currency` gives its currency when typed.
  function bigAmount(name,currency) {
    const input=controls.namedItem(name), label=input.closest('label'), preview=element('span'); preview.className='sum-preview'
    label.classList.add('big-amount'); input.closest('.money-input').append(preview)
    $('#accountAmount').append(label)
    pad.add(input,currency); pad.focus(input)
  }
  const detail=$('#accountDetail')
  let kind,original,target,shown
  const openPortfolios=new Map()
  const hidden=()=>read().settings.totalsHidden
  // On investment accounts a balance fix is a market value update.
  const investing=accountId=>read().accounts.find(a=>a.id===accountId)?.type==='investment'
  const titleOf=key=>key==='adjustments' && investing(target)?'value update':titles[key]
  const money=(value,currency)=>currency+' '+(hidden()?'••••':formatMoney(value,currency))
  // `copy` (money in or a transfer) prefills a new entry from an existing one, dated now.
  function open(key,record=null,accountId=null,copy=null) {
    // A converted copy from the Ledger opens the stored record.
    record=storedRecord(record); copy=storedRecord(copy)
    const data=read(), source=record ?? copy
    kind=key; original=record; target=accountId ?? record?.accountId
    $('#accountFields').replaceChildren(); $('#accountAmount').replaceChildren(); $('#accountError').textContent=''
    const keyed=keyedKinds.includes(key)
    pad.forget(); dialog.classList.toggle('keyed',keyed)
    $('#saveAccount').hidden=keyed; $('#accountKeypad').hidden=!keyed
    // Switching Money in ↔ Transfer in an open sheet fades the new fields in.
    const fields=$('#accountFields')
    fields.classList.remove('fields-in')
    if(dialog.open) {fields.offsetWidth; fields.classList.add('fields-in')}
    $('#removeAccountItem').hidden=!record
    $('#accountTitle').textContent=(record?'Edit ':copy?'Duplicate ':'New ')+titleOf(key)
    const switcher=$('#accountKinds')
    if(record || copy || !['deposits','transfers'].includes(key)) switcher.hidden=true
    else kindSwitch(switcher,data,key.slice(0,-1),next=>{
      if(next==='expense') dialog.switchTo($('#editor'),app.addExpense)
      else open(next+'s')
    })
    $('#saveAccount').textContent=record?'Save changes':'Save '+titleOf(key)
    // New entries only offer active accounts; an edited entry keeps the account it already uses.
    // A duplicate keeps the original's accounts too, even archived ones, rather than swapping one in silently.
    const usable=activeAccounts(data,[source?.accountId,source?.from,source?.to].filter(Boolean))
    if(key==='accounts') {
      field('Account name','label',record?.name)
      const typeField=field('Type','type',record?.type ?? 'bank',Object.entries(accountTypes).map(([key,[label,icon]])=>[key,icon+' '+label]))
      const currency=element('select')
      currency.name='currency'; currency.setAttribute('aria-label','Account currency')
      currency.replaceChildren(...data.settings.enabled.map(c=>new Option(c,c)))
      currency.value=record?.currency ?? data.settings.currency
      // Amounts are stored in the account's currency, so it can only change before anything uses the account.
      const locked=Boolean(record) && accountInUse(data,record.id)
      currency.disabled=locked
      moneyField('Opening balance','opening',record?plain(BigInt(record.opening),record.currency):'0',currency,true)
      const owed=element('small','Tap ± for money you owe, such as a credit card balance.'); owed.className='field-hint'
      const invest=element('small','For an investment you already hold, enter the amount you put in. Then open the account and tap Update value with today’s value, so the gain shows.')
      invest.className='field-hint'
      $('#accountFields').append(owed,invest)
      const portfolio=field('Portfolio (optional)','portfolio',record?.portfolio ?? '')
      portfolio.required=false; portfolio.maxLength=40; portfolio.placeholder='e.g. US stocks'; portfolio.setAttribute('list','portfolioNames')
      const names=element('datalist'); names.id='portfolioNames'
      names.append(...[...new Set(data.accounts.map(a=>a.portfolio).filter(Boolean))].map(n=>new Option(n)))
      portfolio.after(names)
      // Slow-moving investments such as a pension can ask less often, or never.
      const interval=field('Remind me to update the value','updateEvery',String(record?.updateEvery ?? 7),Object.entries(updateIntervals).sort(([a],[b])=>(Number(a) || 1e9)-(Number(b) || 1e9)))
      const showHint=()=>{const investment=typeField.value==='investment'; owed.hidden=investment; invest.hidden=!investment || Boolean(record); portfolio.closest('label').hidden=interval.closest('label').hidden=!investment}
      showHint(); typeField.addEventListener('change',showHint)
      if(locked) {
        const hint=element('small','The currency can’t change because this account has entries or a goal. To use another currency, add a new account and archive this one.')
        hint.className='field-hint'; $('#accountFields').append(hint)
      }
      const group=element('fieldset'); group.className='toggle-list'; group.append(element('legend','Default account for'))
      for(const p of data.paymentTypes) {
        const label=element('label'),box=element('input')
        box.type='checkbox'; box.setAttribute('switch',''); box.name='payment'; box.value=p.id
        box.checked=record?.paymentIds.includes(p.id) ?? false
        box.disabled=data.accounts.some(a=>a.id!==record?.id && a.paymentIds.includes(p.id))
        label.append(document.createTextNode(p.name),box);group.append(label)
      }
      $('#accountFields').append(group)
      if(record) {
        const label=element('label'),box=element('input')
        box.type='checkbox'; box.setAttribute('switch',''); box.name='archived'; box.checked=record.archived
        label.className='toggle-row toggle-card'
        const text=element('span','Archive'); text.append(element('small','Hide it from lists and new entries. Its history stays.'))
        label.append(text,box)
        $('#accountFields').append(label)
      }
    } else if(key==='adjustments') {
      const account=data.accounts.find(a=>a.id===target)
      const investment=account.type==='investment'
      if(record) moneyField(investment?'Market change (tap ± for a loss)':'Adjustment (tap ± to lower the balance)','change',plain(BigInt(record.amount),account.currency),account.currency,true)
      else {
        moneyField(investment?'Current value':'Actual balance','actual','',account.currency,true)
        const hint=element('small','The app shows '+account.currency+' '+formatMoney(balances(data).get(account.id),account.currency)+'. The difference is recorded as '+(investment?'a market change.':'a balance fix.'))
        hint.className='field-hint'; $('#accountFields').append(hint)
      }
      when(record)
    } else if(key==='deposits') {
      field('Source','source',source?.source).placeholder='Where did it come from?'
      const code=moneyField('Amount','amount',source?decimal(source.amount,currencyOf(data,source.accountId)):'','')
      const account=field('Receiving account','account',source?.accountId ?? target,choices(usable))
      const sync=()=>{code.textContent=currencyOf(data,account.value); pad.refresh()}
      sync(); account.onchange=sync
      when(record)
      repeatField(record)
      bigAmount('amount',()=>currencyOf(data,account.value))
    } else if(key==='goals') {
      field('Goal name','label',record?.name)
      const code=moneyField('Target amount','target',record?decimal(record.target,currencyOf(data,record.accountId)):'','')
      const available=usable.filter(a=>!data.goals.some(g=>g.id!==record?.id && g.accountId===a.id))
      const account=field('Savings account','account',record?.accountId,choices(available))
      const sync=()=>code.textContent=currencyOf(data,account.value)
      sync(); account.onchange=sync
    } else {
      const sentCode=moneyField('Amount sent','amount',source?decimal(source.amount,currencyOf(data,source.from)):'','')
      const row=pair()
      const from=field('From account','from',source?.from ?? (usable.some(a=>a.id===target)?target:null),choices(usable),'text',row)
      const to=field('To account','to',null,[],'text',row)
      // Across currencies, ask what arrived too; the rate is worked out from the two amounts.
      const receivedCode=moneyField('Amount received','received',source && source.received!==source.amount?decimal(source.received,currencyOf(data,source.to)):'','')
      const receivedField=receivedCode.closest('label'), rate=element('small'); rate.className='field-hint transfer-rate'
      receivedField.after(rate)
      function showRate() {
        const fromCurrency=currencyOf(data,from.value), toCurrency=currencyOf(data,to.value)
        const crossing=fromCurrency!==toCurrency
        receivedField.hidden=rate.hidden=!crossing
        controls.namedItem('received').required=crossing
        sentCode.textContent=fromCurrency; receivedCode.textContent=toCurrency
        rate.textContent='Enter both amounts to see the rate.'
        if(!crossing) return
        try {
          const sent=amount(controls.namedItem('amount').value.trim(),fromCurrency), got=amount(controls.namedItem('received').value.trim(),toCurrency)
          rate.textContent=rateText(sent,fromCurrency,got,toCurrency)
        } catch {}
      }
      function destinations() {
        const keep=to.value
        to.replaceChildren(...choices(usable.filter(a=>a.id!==from.value)).map(([key,text])=>new Option(text,key)))
        if([...to.options].some(o=>o.value===keep)) to.value=keep
        showRate()
      }
      destinations()
      if(source) {to.value=source.to; showRate()}
      from.onchange=destinations; to.onchange=showRate
      controls.namedItem('amount').oninput=controls.namedItem('received').oninput=showRate
      when(record)
      repeatField(record)
      bigAmount('amount',()=>currencyOf(data,from.value))
      pad.add(controls.namedItem('received'),()=>currencyOf(data,to.value))
      pad.focus(controls.namedItem('amount'))
    }
    dialog.showModal()
  }
  function build(data) {
    const value=name=>controls.namedItem(name).value.trim()
    const base={version:1,id:original?.id ?? id()}
    if(kind==='accounts') {
      const currency=value('currency')
      const type=value('type')
      return {...base,version:4,name:value('label'),type,currency,opening:signedAmount(value('opening'),currency),
        paymentIds:new FormData(form).getAll('payment'),archived:controls.namedItem('archived')?.checked ?? false,
        portfolio:type==='investment'?value('portfolio').replace(/\s+/g,' '):'',
        updateEvery:type==='investment'?Number(value('updateEvery')):original?.updateEvery ?? 7}
    }
    if(kind==='adjustments') {
      const account=data.accounts.find(a=>a.id===target)
      check(account,'Account no longer exists.')
      if(original) {
        const change=signedAmount(value('change'),account.currency)
        check(change!==0 || account.type==='investment','A balance fix cannot be zero. Delete it instead.')
        return {...original,version:2,amount:change,date:value('date'),time:value('time')}
      }
      const fix=balanceFix(data,account.id,signedAmount(value('actual'),account.currency),value('date'),value('time'))
      check(fix,'The balance already matches.')
      return fix
    }
    const accountId=value(kind==='transfers'?'from':'account')
    const account=data.accounts.find(a=>a.id===accountId)
    check(account,'Account no longer exists.')
    if(kind==='deposits') return {...base,accountId,source:value('source'),version:2,amount:amount(value('amount'),account.currency),date:value('date'),time:value('time')}
    if(kind==='goals') return {...base,name:value('label'),accountId,target:amount(value('target'),account.currency)}
    const destination=data.accounts.find(a=>a.id===value('to'))
    check(destination && destination.id!==accountId,'Choose a different account to receive the transfer.')
    const sent=amount(value('amount'),account.currency)
    const received=destination.currency===account.currency?sent:amount(value('received'),destination.currency)
    return {...base,version:3,from:accountId,to:destination.id,amount:sent,received,date:value('date'),time:value('time')}
  }
  async function store(key,prior,next,rule=null,pause=[]) {
    const remove=next===null
    await save(data=>{
      if(rule) data.recurring.push(rule)
      for(const item of data.recurring) if(pause.includes(item.id)) item.paused=true
      const list=data[key], index=prior?list.findIndex(r=>r.id===prior.id):-1
      if(prior) check(JSON.stringify(list[index])===JSON.stringify(prior),'This record changed. Reopen it to continue.')
      if(key==='accounts' && prior && (remove || next.currency!==prior.currency)) check(!accountInUse(data,prior.id),
        remove?'This account has history or a goal. Archive it instead to hide it.':'This account has entries or a goal, so its currency can’t change.')
      if(remove) list.splice(index,1)
      else if(prior) list[index]=next
      else list.push(next)
    })
  }
  // Archiving an account that recurring items still use: offer to pause them, so the Due card
  // doesn't keep adding entries to an account that is hidden everywhere else.
  function archiving(next) {
    if(kind!=='accounts' || !original || original.archived || !next?.archived) return []
    const data=read(), rules=rulesUsingAccount(data,original.id)
    if(!rules.length) return []
    const name=id=>data.accounts.find(a=>a.id===id)?.name
    const titles=rules.map(r=>r.entry.name ?? r.entry.source ?? name(r.entry.from)+' → '+name(r.entry.to))
    const many=rules.length>1
    return confirm((many?rules.length+' recurring items use':'A recurring item uses')+' this account: '+titles.join(', ')+'.\n\nPause '+(many?'them':'it')+' too? Choose Cancel to keep '+(many?'them':'it')+' running.')?rules.map(r=>r.id):[]
  }
  async function submit(remove) {
    try {
      if(!remove && keyedKinds.includes(kind)) {check(controls.namedItem('amount').value.trim(),'Enter an amount.'); pad.settle()}
      const next=remove?null:build(read())
      // Nothing changed: just close, with nothing to confirm or save.
      if(original && next && sameRecord(next,original)) {app.tick(); dialog.close(); return}
      if(original && !confirm((remove?'Delete':'Save changes to')+' this '+titleOf(kind)+'?')) return
      const repeat=!original && controls.namedItem('repeat')?.value
      // Tick before saving, while iOS still treats this as the tap on Save.
      if(!remove) app.tick()
      await store(kind,original,next,repeat?ruleFrom(kind.slice(0,-1),next,repeat):null,archiving(next))
      dialog.close()
    } catch(error) {$('#accountError').textContent=error.message}
  }
  // Delete money in or a transfer from the Ledger. Returns true when deleted.
  async function remove(key,record) {
    record=storedRecord(record)
    if(!confirm('Delete this '+titles[key]+'?')) return false
    await store(key,record,null)
    return true
  }
  // Move an account up or down among the accounts in the same list (active or archived).
  async function move(accountId,step) {
    await save(data=>{
      const list=data.accounts, index=list.findIndex(a=>a.id===accountId)
      check(index>=0,'Account no longer exists.')
      let other=index+step
      while(list[other] && list[other].archived!==list[index].archived) other+=step
      if(!list[other]) return
      ;[list[index],list[other]]=[list[other],list[index]]
    })
  }
  function historyRow(entry,data,account) {
    const r=entry.record, row=element('div'), face=element('button'), info=element('span'), amounts=element('span')
    const others=new Map(data.accounts.map(a=>[a.id,a.name])), categories=new Map(data.categories.map(c=>[c.id,c.name]))
    const [title,meta]={
      expense:()=>[r.name,['Expense',r.time,categories.get(r.categoryId)].filter(Boolean).join(' · ')],
      deposit:()=>[r.source,['Money in',r.time].filter(Boolean).join(' · ')],
      transfer:()=>{
        const fromCurrency=currencyOf(data,r.from), toCurrency=currencyOf(data,r.to)
        return [(entry.delta<0?'To ':'From ')+others.get(entry.other),['Transfer',r.time,fromCurrency===toCurrency?null:rateText(r.amount,fromCurrency,r.received,toCurrency).split(' · ')[0]].filter(Boolean).join(' · ')]
      },
      adjustment:()=>{
        const [label,note]=account.type==='investment'?(r.amount===0?['Value confirmed','No change']:['Market change','Value update']):['Balance fix','Correction']
        return [label,[note,r.time].filter(Boolean).join(' · ')]
      }
    }[entry.kind]()
    row.className='record-item'; face.className='record-face'; face.type='button'; amounts.className='history-amounts'
    info.append(element('span',title),element('small',meta))
    const sign=entry.delta>0?'+':entry.delta<0?'−':''
    const delta=element('b',hidden()?'••••':sign+formatMoney(BigInt(Math.abs(entry.delta)),account.currency))
    if(entry.delta>0) delta.className='inflow'
    amounts.append(delta,element('small',hidden()?'':'Balance '+formatMoney(entry.balance,account.currency)))
    face.append(info,amounts)
    face.onclick=()=>{
      if(entry.kind==='expense') app.editExpense(r)
      else if(entry.kind==='adjustment') open('adjustments',r,account.id)
      else open(entry.kind+'s',r)
    }
    row.append(face); return row
  }
  // Invested, gain and last update for an investment account.
  function performance(data,account) {
    const p=investmentPerformance(data,account.id), box=element('dl'), c=account.currency
    box.className='performance'
    const sign=p.gain>0n?'+':p.gain<0n?'−':''
    const gain=hidden()?'••••':sign+c+' '+formatMoney(p.gain<0n?-p.gain:p.gain,c)+(p.percent===null?'':' · '+(p.percent>0?'+':'')+p.percent.toFixed(1)+'%')
    const due=valuationsDue(data,localDate()).includes(account.id)
    for(const [term,value,cls] of [['Invested',money(p.invested,c)],['Gain',gain,p.gain>0n?'gain':p.gain<0n?'loss':''],['Last updated',(p.updated?[p.updated,p.updatedTime].filter(Boolean).join(' '):'Not yet')+(due?' · Update due':''),due?'loss':'']]) {
      const dt=element('dt',term), dd=element('dd',value)
      if(cls) dd.className=cls
      box.append(dt,dd)
    }
    return box
  }
  function portfolioGroup(data,name,accounts,row,totals) {
    const group=element('details'), summary=element('summary'), info=element('span')
    group.className='portfolio'; group.open=openPortfolios.get(name) ?? true
    group.addEventListener('toggle',()=>openPortfolios.set(name,group.open))
    const sums=[...portfolioSummary(data,accounts.map(a=>a.id),totals)]
    info.append(element('span',name),element('small',accounts.length+(accounts.length===1?' holding':' holdings')))
    const values=element('span'); values.className='portfolio-values'
    for(const [currency,sum] of sums) values.append(amountBlock(currency,hidden()?'••••':formatMoney(sum.value,currency),[gainPill(sum.percent)].filter(Boolean)))
    const icon=element('span','🗂️'); icon.className='account-icon'; icon.setAttribute('aria-hidden','true')
    summary.append(icon,info,values)
    const list=element('div'); list.className='portfolio-list'; list.append(...accounts.map(row))
    group.append(summary,list)
    return group
  }
  function renderDetail() {
    const data=read(), account=data.accounts.find(a=>a.id===shown)
    if(!account) {if(detail.open) detail.close(); return}
    const balance=balances(data).get(account.id), history=accountHistory(data,account.id)
    const flow=monthFlow(history,localDate().slice(0,7)), [type,icon]=accountTypes[account.type]
    $('#detailTitle').textContent=account.name
    const summary=element('div'), label=element('small',icon+' '+type+(account.portfolio?' · '+account.portfolio:'')+' · '+account.currency+(account.archived?' · Archived':''))
    summary.className='detail-summary'
    const flows=element('div'); flows.className='detail-flow'
    flows.append(element('span','This month'),element('span','In '+(hidden()?'••••':(flow.in?'+':'')+formatMoney(flow.in,account.currency))),element('span','Out '+(hidden()?'••••':(flow.out?'−':'')+formatMoney(flow.out,account.currency))))
    summary.append(label,element('strong',money(balance,account.currency)),flows)
    if(account.type==='investment') summary.append(performance(data,account))
    const actions=element('div'); actions.className='detail-actions'
    const fix=element('button',account.type==='investment'?'Update value':'Fix balance'), up=element('button','Move up'), down=element('button','Move down')
    for(const b of [fix,up,down]) b.type='button'
    const peers=data.accounts.filter(a=>a.archived===account.archived), position=peers.indexOf(account)
    up.disabled=position===0; down.disabled=position===peers.length-1
    fix.onclick=()=>open('adjustments',null,account.id)
    up.onclick=()=>move(account.id,-1); down.onclick=()=>move(account.id,1)
    actions.append(fix,up,down)
    const days=new Map()
    for(const entry of history) {
      if(!days.has(entry.date)) days.set(entry.date,[])
      days.get(entry.date).push(entry)
    }
    const list=[...days].flatMap(([date,entries])=>{
      const records=element('div'); records.className='day-records'
      records.append(...entries.map(entry=>historyRow(entry,data,account)))
      const heading=element('h3',dayHeading(date)); heading.className='detail-date'
      return [heading,records]
    })
    const opening=element('p','Opening balance '+money(BigInt(account.opening),account.currency)); opening.className='detail-opening'
    $('#detailBody').replaceChildren(summary,actions,...(list.length?list:[element('p','No activity yet.')]),opening)
  }
  function showAccount(accountId) {
    shown=accountId; renderDetail()
    if(!detail.open) detail.showModal()
  }
  form.onsubmit=e=>{e.preventDefault();submit(false)}
  $('#removeAccountItem').onclick=()=>submit(true)
  $('#cancelAccount').onclick=()=>dialog.close()
  $('#closeDetail').onclick=()=>detail.close()
  $('#editAccount').onclick=()=>{const a=read().accounts.find(a=>a.id===shown); if(a) open('accounts',a)}
  $('#newAccount').onclick=()=>{app.tick(); open('accounts')}
  $('#newGoal').onclick=()=>open('goals')
  // Net worth over time: a bar per month end in one currency; tap a bar for its figure and change.
  // The period (6M, 1Y or All) is remembered on this device.
  const worthKey='recorder-worth-range'
  let worthMonth=null
  // Net worth over time folds inside the net worth card; the chart icon opens it. Remembered on this device.
  const worthOpenKey='recorder-worth-open'
  const worthOpen=()=>{try {return localStorage.getItem(worthOpenKey)==='open'} catch {return false}}
  const monthName=new Intl.DateTimeFormat(undefined,{month:'short',year:'numeric',timeZone:'UTC'})
  const monthOnly=new Intl.DateTimeFormat(undefined,{month:'short',timeZone:'UTC'})
  const asDate=month=>new Date(month+'-01T00:00:00Z')
  // "Nov ’26" on the axis, so it does not read as 26 November.
  const monthShort={format:date=>monthOnly.format(date)+' ’'+String(date.getUTCFullYear()).slice(2)}
  function renderWorth(data,masked) {
    const card=$('#worthHistory'), toggle=$('#worthToggle')
    toggle.hidden=!activeAccounts(data).length
    card.hidden=toggle.hidden || !worthOpen()
    toggle.setAttribute('aria-expanded',String(!card.hidden))
    toggle.setAttribute('aria-label',card.hidden?'Show net worth over time':'Hide net worth over time')
    if(card.hidden) return
    const now=localDate().slice(0,7), span=Number(localStorage.getItem(worthKey) ?? 12)
    for(const button of $('#worthRange').querySelectorAll('button')) button.setAttribute('aria-pressed',String(Number(button.dataset.months)===span))
    glide($('#worthRange'))
    // From the first month with an entry, or the start of the period if that is later.
    let start=firstActiveMonth(data,now)
    if(span) {
      const [y,m]=now.split('-').map(Number), back=new Date(Date.UTC(y,m-span,1)).toISOString().slice(0,7)
      if(back>start) start=back
    }
    const series=netWorthSeries(data,monthsBetween(start,now)), codes=[...series.keys()].sort().filter(shows)
    // One currency, chosen as the Analytics chart chooses: the title bar's, else the default, else the first.
    toggle.hidden=!codes.length; card.hidden=card.hidden || !codes.length
    if(card.hidden) return
    const code=codes.includes(data.settings.currency)?data.settings.currency:codes[0], points=series.get(code)
    if(!points.some(p=>p.month===worthMonth)) worthMonth=points.at(-1).month
    // Bars grow from a zero line, down for a negative month (more owed than held).
    const values=points.map(p=>p.value)
    const hi=values.reduce((a,b)=>b>a?b:a,0n), lo=values.reduce((a,b)=>b<a?b:a,0n), range=hi-lo || 1n
    const at=value=>Number((value-lo)*1000n/range)/10, zero=at(0n)
    const chart=$('#worthChart')
    chart.style.setProperty('--count',points.length); chart.style.setProperty('--zero',zero+'%')
    chart.classList.toggle('has-negative',lo<0n)
    chart.replaceChildren(...points.map(p=>{
      const bar=element('span')
      bar.dataset.month=p.month
      bar.className='worth-bar'+(p.value<0n?' negative':'')+(p.month===worthMonth?' picked':'')
      bar.style.setProperty('--from',Math.min(at(p.value),zero)+'%'); bar.style.setProperty('--to',Math.max(at(p.value),zero)+'%')
      return bar
    }))
    const marks=points.length>2?[points[0],points[Math.floor((points.length-1)/2)],points.at(-1)]:points
    $('#worthAxis').replaceChildren(...marks.map(p=>element('span',monthShort.format(asDate(p.month)))))
    const money=value=>masked?'••••':code+' '+formatMoney(value,code)
    chart.setAttribute('aria-label','Net worth by month in '+code+', '+monthName.format(asDate(points[0].month))+' '+money(points[0].value)+' to '+monthName.format(asDate(points.at(-1).month))+' '+money(points.at(-1).value))
    // The picked month (the latest by default) and how it changed from the month before.
    const i=points.findIndex(p=>p.month===worthMonth), picked=points[i], before=points[i-1]
    const detail=$('#worthDetail'), figure=element('strong',money(picked.value))
    detail.replaceChildren(element('span',monthName.format(asDate(picked.month))),figure)
    if(before) {
      const moved=picked.value-before.value, sign=moved>0n?'+':moved<0n?'−':''
      const from=' from '+(before.month.slice(0,4)===picked.month.slice(0,4)?monthOnly:monthName).format(asDate(before.month))
      const change=element('span',moved===0n?'No change'+from:masked?'••••':sign+code+' '+formatMoney(moved<0n?-moved:moved,code)+from)
      change.className='worth-change '+(moved>0n?'gain':moved<0n?'loss':'')
      detail.append(change)
    }
  }
  $('#worthChart').addEventListener('click',event=>{
    const bars=[...$('#worthChart').children]
    if(!bars.length) return
    const centre=bar=>{const r=bar.getBoundingClientRect(); return r.left+r.width/2}
    const nearest=bars.reduce((best,bar)=>Math.abs(centre(bar)-event.clientX)<Math.abs(centre(best)-event.clientX)?bar:best)
    if(nearest.dataset.month===worthMonth) return
    app.tick(); worthMonth=nearest.dataset.month; renderWorth(app.view(),hidden())
  })
  for(const button of $('#worthRange').querySelectorAll('button')) button.addEventListener('click',()=>{
    if(button.getAttribute('aria-pressed')==='true') return
    app.tick(); localStorage.setItem(worthKey,button.dataset.months); renderWorth(app.view(),hidden())
  })
  // The currency in the title bar ('' for All) narrows the page to that currency's accounts.
  const shows=code=>!app.currency() || code===app.currency()
  const listed=accounts=>accounts.filter(a=>shows(a.currency))
  $('#worthToggle').addEventListener('click',()=>{
    app.tick(); try {localStorage.setItem(worthOpenKey,worthOpen()?'closed':'open')} catch {}
    renderWorth(app.view(),hidden())
    if(!$('#worthHistory').hidden) enter($('#worthHistory'))
  })
  function render() {
    // The list, totals and charts show the app's view, which may be converted into one currency.
    const data=app.view(), totals=balances(data), byId=new Map(data.accounts.map(a=>[a.id,a]))
    const masked=hidden()
    const sums=[...accountTotals(data,totals)].sort(([a],[b])=>a.localeCompare(b)).filter(([c])=>shows(c))
    if(!sums.length && app.currency()) sums.push([app.currency(),0n])
    $('#accountSummary').hidden=!data.accounts.length
    $('#accountTotals').replaceChildren(...sums.map(([currency,total])=>{
      const item=element('div'); item.append(element('small',(data!==read()?'≈ ':'')+currency),element('strong',masked?'••••':formatMoney(total,currency)))
      return item
    }))
    // With investment accounts, the headline is net worth, with cash and investments below it.
    const worth=netWorth(data,totals), split=[...worth.investments.keys()].some(shows)
    $('#accountTotalLabel').textContent=split?'Net worth':'Total balance'
    $('#worthBreakdown').hidden=!split
    // One row per currency, with cash and investments in aligned columns.
    const codes=[...new Set([...worth.cash.keys(),...worth.investments.keys()])].sort().filter(shows)
    const cell=(text,role='cell')=>{const el=element('span',text); el.setAttribute('role',role); return el}
    const line=cells=>{const row=element('div'); row.setAttribute('role','row'); row.append(...cells); return row}
    const amount=(map,c)=>map.has(c)?(masked?'••••':formatMoney(map.get(c),c)):'—'
    $('#worthBreakdown').replaceChildren(
      line([cell('Currency','columnheader'),cell('Cash','columnheader'),cell('Investments','columnheader')]),
      ...codes.map(c=>line([cell(c,'rowheader'),cell(amount(worth.cash,c)),cell(amount(worth.investments,c))])))
    renderWorth(data,masked)
    $('#newGoal').disabled=!activeAccounts(data).some(a=>!data.goals.some(g=>g.accountId===a.id))
    const list=(selector,items,empty)=>$(selector).replaceChildren(...(items.length?items:[element('p',empty)]))
    const due=new Set(valuationsDue(data,localDate()))
    const row=a=>{
      const tags=a.type==='investment'?[gainPill(investmentPerformance(data,a.id,totals).percent),due.has(a.id)?dueTag():null].filter(Boolean):[]
      return accountRow(a,masked?'••••':formatMoney(totals.get(a.id),a.currency),()=>showAccount(a.id),tags)
    }
    // Investment accounts sharing a portfolio name are grouped where the first of them appears.
    const groups=new Map(), rows=[]
    for(const a of listed(activeAccounts(data))) {
      const name=a.type==='investment' && a.portfolio
      if(!name) {rows.push(row(a)); continue}
      if(!groups.has(name)) {groups.set(name,[]); rows.push(name)}
      groups.get(name).push(a)
    }
    list('#accountList',rows.map(entry=>typeof entry==='string'?portfolioGroup(data,entry,groups.get(entry),row,totals):entry),
      !data.accounts.length?'Add an account with its current balance to get started.':
        listed(activeAccounts(data)).length || !activeAccounts(data).length?'All accounts are archived.':'No '+app.currency()+' accounts.')
    $('#valueReminder').hidden=!due.size
    $('#valueReminder').textContent=(due.size===1?'1 investment needs':due.size+' investments need')+' a value update. Tap to open '+(data.accounts.find(a=>due.has(a.id))?.name ?? 'it')+'.'
    const tab=document.querySelector('.tab[data-page=accounts]')
    tab.classList.toggle('has-alert',due.size>0)
    tab.setAttribute('aria-label',due.size?'Accounts, '+due.size+' value '+(due.size===1?'update':'updates')+' due':'Accounts')
    const archived=listed(data.accounts.filter(a=>a.archived))
    $('#archivedAccounts').hidden=!archived.length
    $('#archivedAccounts summary').textContent='Archived accounts ('+archived.length+')'
    $('#archivedList').replaceChildren(...archived.map(row))
    list('#goalList',data.goals.filter(g=>shows(byId.get(g.accountId).currency)).map(g=>{
      const a=byId.get(g.accountId),current=totals.get(a.id)
      const button=item(g.name,a.name+' · '+money(current,a.currency)+' of '+a.currency+' '+formatMoney(BigInt(g.target),a.currency),()=>open('goals',g))
      const progress=element('progress');progress.max=g.target;progress.value=Math.max(0,Number(current));progress.setAttribute('aria-label',g.name)
      button.append(progress);return button
    }),'Link a goal to a dedicated savings account to track its balance against a target.')
    if(detail.open) renderDetail()
  }
  $('#valueReminder').onclick=()=>{
    const [first]=valuationsDue(read(),localDate())
    if(first) {app.tick(); showAccount(first)}
  }
  return {render,open,remove}
}
