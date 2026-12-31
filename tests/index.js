import test from 'node:test'
import assert from 'node:assert/strict'
import {amount,decimal,initial,localDate,validate} from '../src/lib/model.js'
import {added,csv,importCSV,restore} from '../src/lib/files.js'
import {deliver} from '../src/ui/share.js'
test('minor units preserve precision for zero, two and three digits',()=>{
  for(const [value,currency,n] of [['45','JPY',45],['1.03','USD',103],['0.001','KWD',1],['90071992547409.91','USD',Number.MAX_SAFE_INTEGER]]){
    assert.equal(amount(value,currency),n); assert.equal(decimal(n,currency),value)
  }
  for(const bad of ['1.1','-1','1e3','0','9007199254740992']) assert.throws(()=>amount(bad,'JPY'))
  assert.equal(localDate(new Date(2026,9,1,0,1)),'2026-10-01')
})
function fixture(){
  const data=initial()
  data.settings.enabled.push('USD')
  data.expenses.push({version:5,accountId:null,paymentId:null,claim:null,time:'12:45',id:'a',name:'=1+2',currency:'USD',amount:1299,date:'2024-02-29',categoryId:data.categories[0].id,note:'"tea",\r\nお茶'})
  return data
}
// A ledger as stored before exchange rates (schema 14 and earlier): settings version 5, no rates.
function legacy(data){
  data.settings.version=5; delete data.settings.rates
  data.paymentTypes=data.paymentTypes.map(({currency,...p})=>({...p,version:1}))
  return data
}
const legacyFixture=()=>legacy(fixture())
test('full backup restores every field and rejects invalid records',()=>{
  const data=fixture()
  assert.deepEqual(restore(JSON.stringify(data)),data)
  data.expenses[0].date='2025-02-29'
  assert.throws(()=>validate(data)); data.version=3; assert.throws(()=>validate(data))
})
test('Excel CSV round trip and atomic rejection of a bad final row',()=>{
  const data=fixture(), encoded=csv(data)
  assert.equal(encoded.charCodeAt(0),0xfeff); assert.ok(encoded.includes("'=1+2"))
  const empty=initial()
  assert.equal(csv(importCSV(empty,encoded)),encoded)
  assert.throws(()=>importCSV(empty,encoded+'bad,row'))
  assert.throws(()=>importCSV(empty,encoded+'"unclosed'))
  assert.equal(empty.expenses.length,0)
})
test('share files, download fallback, and cancelled share',async()=>{
  const f=new File(['test'],'expenses.csv')
  let shared,downloads=0
  const fallback=file=>{assert.equal(file,f); downloads++}
  assert.equal(await deliver(f,{canShare:()=>true,share:async({files})=>{shared=files}},fallback),true)
  assert.deepEqual(shared,[f])
  await deliver(f,{},fallback)
  await deliver(f,{canShare:()=>true,share:async()=>{throw Error()}},fallback)
  assert.equal(await deliver(f,{canShare:()=>true,share:async()=>{throw new DOMException('cancel','AbortError')}},fallback),false)
  assert.equal(downloads,2)
})
import {groupExpenses} from '../src/lib/ledger.js'
test('ledger groups across years and searches names, notes and categories',()=>{
  const data=fixture(), first=data.expenses[0]
  const second={...first,id:'b',categoryId:data.categories[1].id,name:'Taxi',note:'Airport pickup',date:'2025-02-01'}
  const third={...first,id:'c',name:'Coffee',date:'2024-02-28'}
  data.expenses.push(third,second)
  assert.deepEqual(groupExpenses(data,'month').map(([key,items])=>[key,items.map(e=>e.id)]),
    [['2025-02',['b']],['2024-02',['a','c']]])
  assert.deepEqual(groupExpenses(data,'category').map(([key])=>key),['Food & drink','Transport'])
  for(const query of [' TAXI ','airport','Transport']) assert.deepEqual(groupExpenses(data,'category',query),[['Transport',[second]]])
  assert.deepEqual(groupExpenses(data,'month','missing'),[])
  assert.deepEqual(data.expenses.map(e=>e.id),['a','c','b'])
})

import {monthlyLedger,shiftMonth} from '../src/lib/ledger.js'
test('month navigation crosses years and leap February',()=>{
  assert.equal(shiftMonth('2026-01',-1),'2025-12')
  assert.equal(shiftMonth('2025-12',1),'2026-01')
  assert.equal(shiftMonth('2024-02',1),'2024-03')
})
test('monthly totals keep currencies separate and sum exact minor units',()=>{
  const data=fixture(), e=data.expenses[0]
  const records=[e,{...e,amount:Number.MAX_SAFE_INTEGER},{...e,currency:'JPY',amount:1},{...e,date:'2024-03-01'}]
  const month=monthlyLedger(records,'2024-02')
  assert.equal(month.records.length,3)
  assert.equal(month.totals.get('USD'),BigInt(Number.MAX_SAFE_INTEGER)+BigInt(e.amount))
  assert.equal(month.totals.get('JPY'),1n)
  assert.equal(monthlyLedger(records,'2025-02').totals.size,0)
})

test('legacy ledger migrates with original IDs, currency preferences and unknown times',()=>{
  const data=fixture()
  data.version=data.settings.version=1
  delete data.settings.enabled
  data.settings.currency='JPY'
  for(const c of data.categories){c.version=1;delete c.emoji}
  for(const e of data.expenses){e.version=1;delete e.time}
  const result=restore(JSON.stringify(data))
  assert.deepEqual(result.settings.enabled,['MYR','SGD','JPY','USD'])
  assert.equal(result.settings.currency,'JPY')
  assert.deepEqual(result.expenses[0],{...data.expenses[0],version:5,accountId:null,paymentId:null,claim:null,time:''})
  assert.equal(result.categories[0].id,data.categories[0].id)
  result.categories[0].emoji='🍲';result.expenses[0].time='00:05'
  assert.deepEqual(restore(JSON.stringify(result)),result)
  data.expenses[0].version=99
  assert.throws(()=>restore(JSON.stringify(data)))
})
test('new currency defaults, date-only CSV imports, and invalid time rejection',()=>{
  const data=initial()
  assert.deepEqual(data.settings.enabled,['MYR','SGD'])
  assert.equal(data.settings.currency,'MYR')
  // A version 1 CSV (expenses only, no time column) still imports.
  const imported=importCSV(data,'\uFEFFdate,name,category,currency,amount,note\r\n2026-12-01,"\'=Lunch",Food,USD,12.50,"\'-note"\r\n')
  assert.ok(imported.settings.enabled.includes('USD'))
  assert.equal(imported.expenses[0].time,'')
  assert.deepEqual([imported.expenses[0].name,imported.expenses[0].note,imported.expenses[0].amount],['=Lunch','-note',1250])
  imported.expenses[0].time='24:00'
  assert.throws(()=>validate(imported))
})

test('v2 backups gain appearance defaults and preserve theme and privacy on restore',()=>{
  const data=fixture()
  data.version=data.settings.version=2
  for(const e of data.expenses){e.version=2;delete e.claim}
  delete data.settings.theme
  delete data.settings.totalsHidden
  const updated=restore(JSON.stringify(data))
  assert.deepEqual(updated.expenses,data.expenses.map(e=>({...e,version:5,accountId:null,paymentId:null,claim:null})))
  assert.equal(updated.settings.theme,'Teal')
  assert.equal(updated.settings.totalsHidden,false)
  updated.settings.theme='Paper Ledger'; updated.settings.totalsHidden=true
  assert.deepEqual(restore(JSON.stringify(updated)),updated)
  for (const theme of ['Rose','Lavender','Amber','Coral','Forest','Indigo']) {
    const old = {...updated,settings:{...updated.settings,theme}}
    assert.deepEqual(restore(JSON.stringify(old)),{...updated,settings:{...updated.settings,theme:'Teal'}})
  }
  updated.settings.theme='invalid'
  assert.throws(()=>validate(updated))
})

import {categoryBreakdown,currencyTotals} from '../src/lib/ledger.js'
test('daily groups sort dates and times and keep currency totals separate',()=>{
  const data=fixture(), first=data.expenses[0]
  data.expenses.push({...first,id:'b',time:'23:30',currency:'MYR'},{...first,id:'c',date:'2024-03-01'})
  const days=groupExpenses(data,'day')
  assert.deepEqual(days.map(([date])=>date),['2024-03-01','2024-02-29'])
  assert.deepEqual(days[1][1].map(e=>e.id),['b','a'])
  assert.deepEqual(currencyTotals(days[1][1]),new Map([['MYR',1299n],['USD',1299n]]))
})
test('analytics ranks categories and calculates shares within the selected currency',()=>{
  const entries=[['a',2,'SGD'],['a',1,'SGD'],['b',9,'SGD'],['b',20000,'MYR']].map(([categoryId,amount,currency])=>({categoryId,amount,currency}))
  assert.deepEqual(categoryBreakdown(entries,'SGD'),[{categoryId:'b',amount:9n,percent:75},{categoryId:'a',amount:3n,percent:25}])
  assert.deepEqual(categoryBreakdown(entries,'JPY'),[])
})

import {amountSuggestions} from '../src/lib/ledger.js'
test('amount suggestions match the amount and currency, prefer the chosen category, then use and recency',()=>{
  const entry=(name,categoryId,amount,day,extra={})=>({name,categoryId,amount,currency:'MYR',date:'2026-02-'+day,time:'12:00',...extra})
  const history=[entry('Lunch','food',1200,'01'),entry('lunch','food',1200,'02',{paymentId:'card',accountId:'bank'}),
    entry('Grab','transport',1200,'03'),entry('Kopi','food',1150,'04'),entry('Taxi','transport',1300,'05'),
    entry('Big shop','food',2000,'06'),{...entry('Lunch','food',1200,'07'),currency:'SGD'},entry(' ','food',1200,'08')]
  assert.deepEqual(amountSuggestions(history,1200,'MYR','food').map(s=>s.name),['lunch','Grab','Kopi','Taxi'])
  assert.deepEqual(amountSuggestions(history,1200,'MYR','transport').map(s=>s.name),['Grab','lunch','Taxi','Kopi'])
  assert.deepEqual(amountSuggestions(history,1200,'MYR','food')[0],{name:'lunch',categoryId:'food',amount:1200,paymentId:'card',accountId:'bank'})
  assert.deepEqual(amountSuggestions(history,1200,'SGD','food').map(s=>s.name),['Lunch'])
  assert.deepEqual(amountSuggestions(history,1200,'MYR','food',{limit:2}).length,2)
  assert.deepEqual(amountSuggestions(history,0,'MYR','food'),[])
  assert.deepEqual(amountSuggestions(history,5000,'MYR','food'),[])
})

import {spendingComparison} from '../src/lib/ledger.js'
test('monthly comparison uses the same currency and elapsed days across the year boundary',()=>{
  const entries=[['2026-12-01','MYR',200],['2026-12-05','MYR',500],['2027-01-01','MYR',350],['2027-01-02','MYR',400],['2026-12-01','SGD',1000]].map(([date,currency,amount])=>({date,currency,amount}))
  assert.deepEqual(spendingComparison(entries,'2027-01','MYR','2027-01-01'),{difference:150n,partial:true,hasPrior:true})
  assert.deepEqual(spendingComparison(entries,'2027-01','MYR','2027-02-01'),{difference:50n,partial:false,hasPrior:true})
  assert.equal(spendingComparison(entries,'2027-01','USD','2027-01-01').hasPrior,false)
})

test('pending, partial and full reimbursements update all spending totals in the purchase month',()=>{
  const data=fixture(), e=data.expenses[0]
  const original=e.amount
  e.claim={mode:'partial',expected:499,received:null}
  assert.equal(currencyTotals([e]).get('USD'),BigInt(original))
  e.claim.received=399
  assert.equal(monthlyLedger([e],'2024-02').totals.get('USD'),900n)
  assert.equal(categoryBreakdown([e],'USD')[0].amount,900n)
  assert.equal(spendingComparison([e],'2024-02','USD','2024-03-01').difference,900n)
  assert.deepEqual(restore(JSON.stringify(data)),data)
  e.claim={mode:'full',expected:original,received:original}
  assert.equal(currencyTotals([e]).get('USD'),0n)
  assert.deepEqual(categoryBreakdown([e],'USD'),[])
  assert.throws(()=>validate({...data,expenses:[{...e,claim:{...e.claim,received:original+1}}]}))
  e.claim=null
  assert.equal(currencyTotals([e]).get('USD'),BigInt(original))
})
test('version 3 ledgers and CSV imports preserve original purchase amounts without a claim',()=>{
  const old=legacyFixture()
  old.version=old.settings.version=3
  delete old.settings.lastBackup
  old.expenses[0].version=2
  delete old.expenses[0].claim
  const upgraded=restore(JSON.stringify(old))
  assert.equal(upgraded.version,16)
  assert.deepEqual(upgraded.expenses[0],{...old.expenses[0],version:5,accountId:null,paymentId:null,claim:null})
  const plain=importCSV(initial(),csv(upgraded))
  assert.equal(plain.expenses[0].claim,null)
  assert.equal(plain.expenses[0].amount,old.expenses[0].amount)
})

test('migrates an ambiguous export date without treating it as a JSON backup',()=>{
  const old=legacyFixture()
  old.version=4; old.settings.version=3; old.expenses[0].version=3; old.settings.lastExport=12345
  delete old.settings.lastBackup
  const restored=restore(JSON.stringify(old))
  assert.equal(initial().settings.lastBackup,null)
  assert.equal(restored.settings.lastBackup,'unknown')
  assert.equal(restored.settings.lastExport,12345)
  restored.settings.lastBackup=12346
  assert.deepEqual(restore(JSON.stringify(restored)),restored)
  restored.settings.lastBackup='yesterday'
  assert.throws(()=>validate(restored))
})

import {calendarMonth,lastThirtyDays,withinRange,compareRange} from '../src/lib/ledger.js'
test('range presets include both endpoints across months and years',()=>{
  assert.deepEqual(calendarMonth('2024-02'),{kind:'month',start:'2024-02-01',end:'2024-02-29'})
  const range=lastThirtyDays('2026-01-05')
  assert.equal(range.start,'2025-12-07')
  for(const date of [range.start,range.end]) assert.ok(withinRange(date,range))
  for(const date of ['2025-12-06','2026-01-06']) assert.ok(!withinRange(date,range))
})
test('custom comparisons use adjacent equal-length periods and net same-currency amounts',()=>{
  const range={kind:'custom',start:'2024-03-01',end:'2024-03-02'}
  const entry=(date,amount,currency='MYR')=>({date,amount,currency})
  const expenses=[entry('2024-02-27',999),entry('2024-02-28',20),entry('2024-02-29',30),
    {...entry('2024-03-01',100),claim:{received:15}},entry('2024-03-02',5),entry('2024-03-02',999,'SGD'),entry('2024-03-03',999)]
  assert.deepEqual(compareRange(expenses,range,'MYR','2024-03-01'),{difference:40n,partial:false,hasPrior:true})
  assert.equal(compareRange(expenses,calendarMonth('2024-03'),'MYR','2024-03-01').partial,true)
})

import {spendingBreakdown} from '../src/lib/ledger.js'
test('payment migration, backup and CSV preserve ledger compatibility',()=>{
  const old=legacyFixture()
  old.version=5;old.settings.version=4;old.expenses[0].version=3
  delete old.settings.defaultPayment;delete old.paymentTypes;delete old.expenses[0].paymentId
  const data=restore(JSON.stringify(old))
  assert.equal(data.expenses[0].paymentId,null)
  assert.equal(data.settings.defaultPayment,null)
  const card=data.paymentTypes.find(p=>p.name==='Credit card')
  data.expenses[0].paymentId=data.settings.defaultPayment=card.id
  assert.deepEqual(restore(JSON.stringify(data)),data)
  const copy=importCSV(initial(),csv(data))
  assert.equal(copy.paymentTypes.find(p=>p.id===copy.expenses[0].paymentId).name,'Credit card')
  data.expenses[0].paymentId='missing'
  assert.throws(()=>validate(data))
})
test('payment groups include unspecified purchases and use reimbursed net spending per currency',()=>{
  const data=fixture(), e=data.expenses[0], cash=data.paymentTypes[0]
  data.expenses.push({...e,id:'b',paymentId:cash.id,claim:{mode:'partial',expected:299,received:299}},
    {...e,id:'c',currency:'MYR',paymentId:cash.id})
  assert.deepEqual(groupExpenses(data,'payment').map(([key,items])=>[key,items.length]),[['Cash',2],['Unspecified',1]])
  const amounts=spendingBreakdown(data.expenses,'USD','paymentId')
  assert.deepEqual(amounts.map(s=>[s.id,s.amount]),[[null,1299n],[cash.id,1000n]])
})

import {balances,balanceText} from '../src/lib/accounts.js'
test('v6 migrates without charging old expenses to a new account',()=>{
  const old=legacyFixture()
  old.version=6;old.expenses[0].version=4
  delete old.expenses[0].accountId
  for(const key of ['accounts','goals','transfers']) delete old[key]
  const next=restore(JSON.stringify(old))
  assert.equal(next.version,16)
  assert.deepEqual(next.expenses[0],{...old.expenses[0],version:5,accountId:null})
  assert.deepEqual(next.accounts,[])
})
test('transfers move money once, goals follow balances and backups restore all links',()=>{
  const data=fixture(),purchase=data.expenses[0]
  data.accounts=['bank','savings'].map((id,i)=>({version:4,id,name:id,currency:'USD',opening:i?0:50000,paymentIds:[],type:'bank',archived:false,portfolio:'',updateEvery:7}))
  data.goals.push({version:1,id:'goal',name:'Travel',accountId:'savings',target:100000})
  purchase.accountId='bank';purchase.claim={mode:'partial',expected:200,received:200}
  const transfer={version:3,id:'t',from:'bank',to:'savings',amount:2500,received:2500,date:'2026-12-07',time:''}
  data.transfers.push(transfer)
  assert.deepEqual(restore(JSON.stringify(data)),data)
  assert.deepEqual([...balances(data).values()],[46401n,2500n])
  assert.equal(currencyTotals(data.expenses).get('USD'),1099n)
  transfer.amount=transfer.received=3000
  assert.deepEqual([...balances(data).values()],[45901n,3000n])
  transfer.to='bank';assert.throws(()=>validate(data));transfer.to='savings'
  transfer.received=2999;assert.throws(()=>restore(JSON.stringify(data)));transfer.received=3000
  data.transfers=[]
  assert.deepEqual([...balances(data).values()],[48901n,0n])
  assert.equal(balanceText(-12n,'KWD'),'KWD -0.012')
})

test('v7 migration preserves balances and deposits follow their receiving account',()=>{
  const old=legacyFixture()
  old.version=7
  delete old.deposits
  old.accounts=['bank','savings'].map(id=>({version:1,id,name:id,currency:'USD',opening:0,paymentIds:[]}))
  old.goals.push({version:1,id:'trip',name:'Trip',accountId:'savings',target:10000})
  const data=restore(JSON.stringify(old))
  assert.deepEqual(data,{...old,version:16,settings:{...old.settings,version:6,rates:{base:old.settings.currency,values:{}}},paymentTypes:old.paymentTypes.map(p=>({...p,version:2,currency:null})),recurring:[],deposits:[],adjustments:[],accounts:old.accounts.map(a=>({...a,version:4,type:a.id==='savings'?'savings':'bank',archived:false,portfolio:'',updateEvery:7}))})
  const spending=currencyTotals(data.expenses)
  const deposit={version:2,id:'salary',accountId:'bank',source:'Salary',date:'2026-12-08',amount:2000,time:''}
  data.deposits.push(deposit)
  assert.equal(balances(data).get('bank'),2000n)
  deposit.accountId='savings';deposit.amount=3500
  assert.deepEqual([...balances(data).values()],[0n,3500n])
  assert.deepEqual(currencyTotals(data.expenses),spending)
  assert.deepEqual(restore(JSON.stringify(data)),data)
  for(const bad of [{accountId:'missing'},{source:' '},{amount:-1},{date:'2026-02-30'}]) {
    assert.throws(()=>restore(JSON.stringify({...data,deposits:[{...deposit,...bad}]})))
  }
  data.deposits.pop()
  assert.equal(balances(data).get('savings'),0n)
})

import {activityEntries,activityTotals,groupActivity} from '../src/lib/ledger.js'
import {canTransfer} from '../src/lib/accounts.js'
test('ledger activity mixes expenses, money in and transfers, and groups, searches and totals them by kind',()=>{
  const data=fixture(), purchase=data.expenses[0]
  assert.equal(canTransfer(data),false)
  data.accounts=['Bank','Savings'].map(name=>({version:4,id:name.toLowerCase(),name,currency:'USD',opening:0,paymentIds:[],type:'bank',archived:false,portfolio:'',updateEvery:7}))
  assert.equal(canTransfer(data),true)
  purchase.date='2026-12-08'; purchase.claim={mode:'partial',expected:300,received:299}
  data.deposits.push({version:2,id:'d',accountId:'bank',source:'Salary',date:'2026-12-08',amount:500000,time:''})
  data.transfers.push({version:3,id:'t',from:'bank',to:'savings',amount:2500,received:2500,date:'2026-12-07',time:''})
  validate(data)
  const entries=activityEntries(data)
  assert.deepEqual(entries.map(e=>[e.kind,e.currency,e.amount]),[['expense','USD',1000],['deposit','USD',500000],['transfer','USD',2500]])
  assert.deepEqual(groupActivity(entries,'day').map(g=>[g.key,g.entries.map(e=>e.record.id)]),[['2026-12-08',['a','d']],['2026-12-07',['t']]])
  assert.deepEqual(groupActivity(entries,'category').map(g=>[g.label,g.kind]),[['Food & drink','expense'],['Money in','deposit'],['Transfers','transfer']])
  assert.deepEqual(groupActivity(entries,'payment').map(g=>g.label),['Unspecified','Money in','Transfers'])
  // A category named like a kind label stays a separate group.
  data.categories[0].name='Transfers'
  assert.equal(groupActivity(activityEntries(data),'category').length,3)
  for(const [query,id] of [['salary','d'],['SAVINGS','t'],['bank','d'],['tea','a']])
    assert.deepEqual(groupActivity(entries,'day',query).flatMap(g=>g.entries.map(e=>e.record.id)).includes(id),true)
  assert.deepEqual(groupActivity(entries,'day','savings').flatMap(g=>g.entries.map(e=>e.record.id)),['t'])
  assert.deepEqual([...activityTotals(entries,'expense')],[['USD',1000n]])
  assert.deepEqual([...activityTotals(entries,'deposit')],[['USD',500000n]])
  assert.deepEqual([...activityTotals(entries,'transfer')],[['USD',2500n]])
})

import {digits} from '../src/lib/model.js'
test('cached currency digits stay correct and still reject unknown codes',()=>{
  for(let i=0;i<2;i++) {
    assert.deepEqual(['JPY','USD','KWD','MYR'].map(digits),[0,2,3,2])
    assert.throws(()=>digits('XYZ')); assert.throws(()=>digits('usd'))
  }
})

import {accountHistory,accountTotals,balanceFix,monthFlow} from '../src/lib/accounts.js'
test('v8 migration types accounts, history runs balances, totals skip archived and fixes match the target',()=>{
  const old=legacyFixture()
  old.version=8
  delete old.adjustments
  old.accounts=[{version:1,id:'bank',name:'Bank',currency:'USD',opening:10000,paymentIds:[]},{version:1,id:'save',name:'Save',currency:'USD',opening:0,paymentIds:[]},{version:1,id:'yen',name:'Yen',currency:'JPY',opening:500,paymentIds:[]}]
  old.settings.enabled.push('JPY')
  old.goals.push({version:1,id:'g',name:'Trip',accountId:'save',target:5000})
  const purchase=old.expenses[0]
  purchase.accountId='bank'; purchase.date='2026-12-03'; purchase.claim={mode:'full',expected:1299,received:1299}
  old.deposits.push({version:1,id:'d',accountId:'bank',source:'Salary',date:'2026-11-30',amount:2000})
  old.transfers.push({version:1,id:'t',from:'bank',to:'save',amount:3000,date:'2026-12-01'})
  const data=restore(JSON.stringify(old))
  assert.equal(data.version,16)
  assert.deepEqual(data.transfers,[{...old.transfers[0],version:3,received:3000,time:''}])
  assert.deepEqual(data.accounts.map(a=>[a.version,a.type,a.archived]),[[4,'bank',false],[4,'savings',false],[4,'bank',false]])
  assert.deepEqual(data.adjustments,[])
  assert.deepEqual(restore(JSON.stringify(data)),data)
  // Newest first, with the balance after each entry; the reimbursed purchase nets to zero.
  const history=accountHistory(data,'bank')
  assert.deepEqual(history.map(h=>[h.kind,h.delta,h.balance]),[['expense',0,9000n],['transfer',-3000,9000n],['deposit',2000,12000n]])
  assert.equal(history[0].balance,balances(data).get('bank'))
  assert.deepEqual(accountHistory(data,'save').map(h=>[h.delta,h.other]),[[3000,'bank']])
  assert.deepEqual(monthFlow(history,'2026-12'),{in:0n,out:3000n})
  assert.deepEqual(monthFlow(history,'2026-11'),{in:2000n,out:0n})
  // Totals stay per currency and leave out archived accounts.
  assert.deepEqual([...accountTotals(data)],[['USD',12000n],['JPY',500n]])
  data.accounts[2].archived=true
  assert.deepEqual([...accountTotals(data)],[['USD',12000n]])
  // A fix records exactly the difference, can be negative, and is skipped when nothing differs.
  const fix=balanceFix(data,'bank',8500,'2026-12-08')
  assert.equal(fix.amount,-500)
  data.adjustments.push(fix)
  assert.equal(balances(data).get('bank'),8500n)
  assert.equal(accountHistory(data,'bank')[0].kind,'adjustment')
  assert.deepEqual(monthFlow(accountHistory(data,'bank'),'2026-12'),{in:0n,out:3000n})
  assert.equal(balanceFix(data,'bank',8500,'2026-12-08'),null)
  assert.deepEqual(restore(JSON.stringify(data)),data)
  for(const bad of [{amount:0},{accountId:'missing'},{date:'2026-13-01'}]) assert.throws(()=>validate({...data,adjustments:[{...fix,...bad}]}))
  for(const bad of [{type:'loan'},{archived:'no'}]) assert.throws(()=>validate({...data,accounts:[{...data.accounts[0],...bad},...data.accounts.slice(1)]}))
})

import {accountInUse} from '../src/lib/accounts.js'
test('an account is in use once any entry, fix or goal refers to it',()=>{
  const data=initial()
  data.accounts=['a','b'].map(id=>({version:4,id,name:id,currency:'MYR',opening:0,paymentIds:[],type:'bank',archived:false,portfolio:'',updateEvery:7}))
  assert.equal(accountInUse(data,'a'),false)
  for(const [key,record] of [
    ['deposits',{version:2,id:'d',accountId:'a',source:'Pay',amount:1,date:'2026-12-08',time:''}],
    ['adjustments',{version:2,id:'x',accountId:'a',amount:-1,date:'2026-12-08',time:''}],
    ['goals',{version:1,id:'g',name:'Goal',accountId:'a',target:1}],
    ['transfers',{version:3,id:'t',from:'b',to:'a',amount:1,received:1,date:'2026-12-08',time:''}]]) {
    data[key].push(record); validate(data)
    assert.equal(accountInUse(data,'a'),true); data[key].pop()
  }
  data.expenses.push({version:5,accountId:'a',paymentId:null,claim:null,time:'',id:'e',name:'Tea',currency:'MYR',amount:1,date:'2026-12-08',categoryId:data.categories[0].id,note:''})
  assert.equal(accountInUse(data,'a'),true)
  assert.equal(accountInUse(data,'b'),false)
})

import {transferRate} from '../src/lib/accounts.js'
test('cross-currency transfers move the sent and received amounts, derive the rate, and v9 transfers migrate',()=>{
  const old=legacy(initial())
  old.version=9
  old.settings.enabled.push('JPY')
  old.accounts=[['myr','MYR',100000],['sgd','SGD',0],['jpy','JPY',0],['myr2','MYR',0]].map(([id,currency,opening])=>({version:2,id,name:id,currency,opening,paymentIds:[],type:'bank',archived:false}))
  old.transfers.push({version:1,id:'same',from:'myr',to:'myr2',amount:1000,date:'2026-12-01'})
  const data=restore(JSON.stringify(old))
  assert.deepEqual(data.transfers,[{...old.transfers[0],version:3,received:1000,time:''}])
  // MYR 500.00 sent, SGD 149.30 received; JPY has no minor digits.
  data.transfers.push({version:3,id:'fx',from:'myr',to:'sgd',amount:50000,received:14930,date:'2026-12-08',time:''})
  data.transfers.push({version:3,id:'yen',from:'sgd',to:'jpy',amount:10000,received:11250,date:'2026-12-08',time:''})
  assert.deepEqual(restore(JSON.stringify(data)),data)
  assert.deepEqual([...balances(data)],[['myr',49000n],['sgd',4930n],['jpy',11250n],['myr2',1000n]])
  assert.deepEqual(accountHistory(data,'sgd').map(h=>[h.delta,h.balance]),[[-10000,4930n],[14930,14930n]])
  assert.equal(transferRate(50000,'MYR',14930,'SGD').toFixed(4),'0.2986')
  assert.equal((1/transferRate(50000,'MYR',14930,'SGD')).toFixed(4),'3.3490')
  assert.equal(transferRate(10000,'SGD',11250,'JPY'),112.5)
  // Ledger totals count the amount sent, in the sending currency.
  assert.deepEqual([...activityTotals(activityEntries(data),'transfer')],[['MYR',51000n],['SGD',10000n]])
  for(const bad of [{received:0},{received:1.5},{to:'myr'}]) assert.throws(()=>validate({...data,transfers:[{...data.transfers[1],...bad}]}))
  assert.throws(()=>validate({...data,transfers:[{...data.transfers[0],received:999}]}))
  assert.equal(canTransfer({accounts:[data.accounts[0],data.accounts[1]]}),true)
})

import {investmentPerformance,netWorth} from '../src/lib/accounts.js'
test('investment accounts split from cash, net worth stays per currency, and gains come from value updates',()=>{
  const data=initial()
  data.settings.enabled.push('USD')
  const account=(id,type,currency,opening)=>({version:4,id,name:id,currency,opening,paymentIds:[],type,archived:false,portfolio:'',updateEvery:7})
  data.accounts=[account('bank','bank','MYR',500000),account('card','credit','MYR',-32050),account('fund','savings','MYR',1000000),account('us','investment','USD',0)]
  data.transfers.push({version:3,id:'t',from:'bank',to:'us',amount:100000,received:21340,date:'2026-12-01',time:''})
  // An existing savings account switches to investment and keeps its history.
  data.accounts[2].type='investment'; validate(data)
  data.adjustments.push({version:2,id:'up',accountId:'fund',amount:150000,date:'2026-11-30',time:''},{version:2,id:'down',accountId:'fund',amount:-30000,date:'2026-12-08',time:''})
  data.adjustments.push({version:2,id:'drop',accountId:'us',amount:-1340,date:'2026-12-08',time:''})
  validate(data)
  const worth=netWorth(data)
  assert.deepEqual([...worth.cash],[['MYR',367950n]])
  assert.deepEqual([...worth.investments],[['MYR',1120000n],['USD',20000n]])
  assert.deepEqual([...worth.net],[['MYR',1487950n],['USD',20000n]])
  // Opening = amount invested, then updates: MYR 10,000 in, worth 11,200, +12%.
  assert.deepEqual(investmentPerformance(data,'fund'),{value:1120000n,invested:1000000n,gain:120000n,percent:12,updated:'2026-12-08',updatedTime:''})
  // Cross-currency contribution counts at the amount received; losses are negative.
  const us=investmentPerformance(data,'us')
  assert.deepEqual([us.value,us.invested,us.gain,us.updated],[20000n,21340n,-1340n,'2026-12-08'])
  assert.equal(us.percent.toFixed(2),'-6.28')
  assert.deepEqual(investmentPerformance({...data,adjustments:[]},'us'),{value:21340n,invested:21340n,gain:0n,percent:0,updated:null,updatedTime:''})
  // Nothing invested: no percentage.
  data.accounts.push(account('empty','investment','MYR',0)); validate(data)
  assert.equal(investmentPerformance(data,'empty').percent,null)
  // Archived accounts leave every total.
  data.accounts[3].archived=true
  assert.deepEqual([...netWorth(data).investments],[['MYR',1120000n]])
})

import {formatMoney,portfolioSummary,valuationsDue} from '../src/lib/accounts.js'
test('v10 accounts gain an empty portfolio, money formats with thousands, valuations fall due after 7 days, portfolios sum per currency',()=>{
  const old=legacy(initial())
  old.version=10
  old.settings.enabled.push('USD')
  const account=(id,type,currency,opening)=>({version:2,id,name:id,currency,opening,paymentIds:[],type,archived:false})
  old.accounts=[account('bank','bank','MYR',700000),account('voo','investment','USD',100000),account('tsla','investment','USD',50000),account('asw','investment','MYR',300000)]
  const data=restore(JSON.stringify(old))
  assert.equal(data.version,16)
  assert.deepEqual(data.accounts.map(a=>[a.version,a.portfolio]),[[4,''],[4,''],[4,''],[4,'']])
  data.accounts[1].portfolio=data.accounts[2].portfolio='US stocks'
  assert.deepEqual(restore(JSON.stringify(data)),data)
  for(const bad of [{portfolio:' US'},{portfolio:'x'.repeat(41)},{portfolio:null}]) assert.throws(()=>validate({...data,accounts:[data.accounts[0],{...data.accounts[1],...bad},...data.accounts.slice(2)]}))
  assert.throws(()=>validate({...data,accounts:[{...data.accounts[0],portfolio:'Cash'},...data.accounts.slice(1)]}))
  // Formatting keeps exact digits per currency and groups thousands.
  assert.deepEqual([[700000n,'MYR'],[7n,'MYR'],[123456789n,'JPY'],[-1234567890n,'KWD'],[0n,'USD']].map(([v,c])=>formatMoney(v,c)),
    ['7,000.00','0.07','123,456,789','-1,234,567.890','0.00'])
  // Never updated is due; due again 7 days after the latest update; archived accounts are skipped.
  assert.deepEqual(valuationsDue(data,'2026-12-08'),['voo','tsla','asw'])
  data.adjustments.push({version:2,id:'v1',accountId:'voo',amount:12000,date:'2026-12-02',time:''},{version:2,id:'t1',accountId:'tsla',amount:-5000,date:'2026-12-01',time:''},{version:2,id:'a1',accountId:'asw',amount:1,date:'2026-11-20',time:''},{version:2,id:'a2',accountId:'asw',amount:1,date:'2026-12-08',time:''})
  assert.deepEqual(valuationsDue(data,'2026-12-08'),['tsla'])
  assert.deepEqual(valuationsDue(data,'2026-12-09'),['voo','tsla'])
  data.accounts[2].archived=true
  assert.deepEqual(valuationsDue(data,'2026-12-09'),['voo'])
  // Portfolio totals per currency: invested 1,500 + gain 70 = value 1,570 (+4.7%).
  const usd=portfolioSummary(data,['voo','tsla']).get('USD')
  assert.deepEqual([usd.value,usd.invested,usd.gain],[157000n,150000n,7000n])
  assert.equal(usd.percent.toFixed(1),'4.7')
  assert.deepEqual([...portfolioSummary(data,['voo','asw']).keys()],['USD','MYR'])
})

test('an unchanged investment value is confirmed with a zero change, but ordinary accounts still need a difference',()=>{
  const data=initial()
  data.accounts=[['bank','bank'],['fund','investment']].map(([id,type])=>({version:4,id,name:id,currency:'MYR',opening:300000,paymentIds:[],type,archived:false,portfolio:'',updateEvery:7}))
  assert.equal(balanceFix(data,'bank',300000,'2026-12-08'),null)
  const confirm=balanceFix(data,'fund',300000,'2026-12-08')
  assert.equal(confirm.amount,0)
  data.adjustments.push(confirm); validate(data)
  assert.deepEqual(valuationsDue(data,'2026-12-08'),[])
  assert.equal(balances(data).get('fund'),300000n)
  assert.throws(()=>validate({...data,adjustments:[{...confirm,accountId:'bank'}]}))
})

test('v11 money in, transfers and fixes gain an empty time, and same-day entries order by time',()=>{
  const old=legacy(initial())
  old.version=11
  old.accounts=['a','b'].map(id=>({version:3,id,name:id,currency:'MYR',opening:0,paymentIds:[],type:id==='b'?'investment':'bank',archived:false,portfolio:''}))
  old.deposits.push({version:1,id:'d',accountId:'a',source:'Pay',amount:500,date:'2026-12-08'})
  old.transfers.push({version:2,id:'t',from:'a',to:'b',amount:200,received:200,date:'2026-12-08'})
  old.adjustments.push({version:1,id:'x',accountId:'b',amount:10,date:'2026-12-08'})
  const data=restore(JSON.stringify(old))
  assert.equal(data.version,16)
  assert.deepEqual(data.deposits,[{...old.deposits[0],version:2,time:''}])
  assert.deepEqual(data.transfers,[{...old.transfers[0],version:3,time:''}])
  assert.deepEqual(data.adjustments,[{...old.adjustments[0],version:2,time:''}])
  assert.deepEqual(restore(JSON.stringify(data)),data)
  for(const time of ['24:00','9:30','12:60',undefined]) assert.throws(()=>validate({...data,deposits:[{...data.deposits[0],time}]}))
  // The transfer happened before the pay arrived: history runs balances in time order, newest first.
  data.deposits[0].time='18:00'; data.transfers[0].time='09:15'
  assert.deepEqual(accountHistory(data,'a').map(h=>[h.kind,h.balance]),[['deposit',300n],['transfer',-200n]])
  assert.deepEqual(groupActivity(activityEntries(data),'day')[0].entries.map(e=>e.kind),['deposit','transfer'])
  // The latest value update is picked by date and time.
  data.adjustments.push({version:2,id:'y',accountId:'b',amount:-5,date:'2026-12-08',time:'07:00'},{version:2,id:'z',accountId:'b',amount:5,date:'2026-12-08',time:'21:30'})
  const perf=investmentPerformance(data,'b')
  assert.deepEqual([perf.updated,perf.updatedTime],['2026-12-08','21:30'])
  assert.equal(balanceFix(data,'a',0,'2026-12-08','10:05').time,'10:05')
})

test('the Excel CSV holds every transaction with a type, round trips, and rejects unknown accounts whole',()=>{
  const data=initial()
  data.accounts=[['bank','Bank','MYR','bank'],['sgd','=SG','SGD','bank'],['fund','Fund','MYR','investment']].map(([id,name,currency,type])=>({version:4,id,name,currency,opening:0,paymentIds:[],type,archived:false,portfolio:'',updateEvery:7}))
  data.expenses.push({version:5,accountId:'bank',paymentId:null,claim:null,time:'12:00',id:'e',name:'Lunch',currency:'MYR',amount:1250,date:'2026-12-02',categoryId:data.categories[0].id,note:''})
  data.deposits.push({version:2,id:'d',accountId:'bank',source:'Salary',amount:500000,date:'2026-12-01',time:'09:00'})
  data.transfers.push({version:3,id:'t',from:'bank',to:'sgd',amount:50000,received:14930,date:'2026-12-02',time:'08:30'})
  data.adjustments.push({version:2,id:'x',accountId:'bank',amount:-75,date:'2026-12-03',time:''},{version:2,id:'v',accountId:'fund',amount:0,date:'2026-12-03',time:'10:00'})
  const text=csv(data)
  assert.deepEqual(text.split('\r\n').slice(0,6),[
    '﻿"date","time","type","name","category","payment type","account","to account","currency","amount","received currency","received amount","note","claim","claim amount","claim received"',
    '"2026-12-01","09:00","Money in","Salary","","","Bank","","MYR","5000.00","","","","","",""',
    '"2026-12-02","08:30","Transfer","","","","Bank","\'=SG","MYR","500.00","SGD","149.30","","","",""',
    '"2026-12-02","12:00","Expense","Lunch","Food & drink","","Bank","","MYR","12.50","","","","","",""',
    '"2026-12-03","","Balance fix","","","","Bank","","MYR","-0.75","","","","","",""',
    '"2026-12-03","10:00","Value update","","","","Fund","","MYR","0.00","","","","","",""'])
  // Import into the same accounts with no entries, then export again: identical.
  const empty={...structuredClone(data),expenses:[],deposits:[],transfers:[],adjustments:[]}
  const imported=importCSV(empty,text)
  assert.equal(csv(imported),text)
  assert.equal(added(empty,imported),5)
  assert.deepEqual([...balances(imported)],[...balances(data)])
  // Missing accounts or a wrong currency reject the whole file.
  assert.throws(()=>importCSV(initial(),text),/No account named Bank/)
  assert.throws(()=>importCSV(empty,text.replace('"MYR","5000.00"','"SGD","5000.00"')),/holds MYR/)
  assert.throws(()=>importCSV(empty,text.replace('"Money in"','"Gift"')),/Unknown type/)
  assert.throws(()=>importCSV(empty,text+'"2026-12-04","","Money in","Pay","","","","","MYR","1.00","","","","","",""\r\n'),/need an account/)
})

test('the Excel CSV keeps payment types and claims, creates new payment types, and still reads version 2 files',()=>{
  const data=initial(), card=data.paymentTypes.find(p=>p.name==='Credit card'), food=data.categories[0].id
  data.paymentTypes.push({version:1,id:'tng',name:'=TNG',color:'#123456'})
  const ex=(id,fields)=>({version:5,accountId:null,paymentId:null,claim:null,time:'12:00',id,name:'Lunch',currency:'MYR',amount:4500,date:'2026-12-01',categoryId:food,note:'',...fields})
  data.expenses.push(ex('a',{paymentId:card.id,claim:{mode:'partial',expected:2000,received:null}}),
    ex('b',{paymentId:'tng',claim:{mode:'full',expected:4500,received:4500},time:'13:00'}),ex('c',{time:'14:00'}))
  const text=csv(data)
  assert.deepEqual(text.split('\r\n').slice(1,4),[
    '"2026-12-01","12:00","Expense","Lunch","Food & drink","Credit card","","","MYR","45.00","","","","Partial","20.00",""',
    '"2026-12-01","13:00","Expense","Lunch","Food & drink","\'=TNG","","","MYR","45.00","","","","Full","45.00","45.00"',
    '"2026-12-01","14:00","Expense","Lunch","Food & drink","","","","MYR","45.00","","","","","",""'])
  // Into a ledger without =TNG: it is created, and the file exports the same again.
  const imported=importCSV(initial(),text), strip=({id,paymentId,categoryId,...e})=>e
  assert.equal(csv(imported),text)
  assert.deepEqual(imported.expenses.map(strip),data.expenses.map(strip))
  assert.equal(imported.paymentTypes.at(-1).name,'=TNG')
  // A bad claim or a claim on a transfer rejects the whole file.
  assert.throws(()=>importCSV(initial(),text.replace('"Partial","20.00"','"Half","20.00"')),/Unknown claim/)
  assert.throws(()=>importCSV(initial(),text.replace('"Partial","20.00"','"Partial","50.00"')),/within the purchase/)
  assert.throws(()=>importCSV(initial(),text.replace('"","","",""\r\n','"","","","20.00"\r\n')),/needs a claim/)
  // Version 2 files import without payment types or claims.
  const v2='\uFEFF"date","time","type","name","category","account","to account","currency","amount","received currency","received amount","note"\r\n"2026-12-01","12:00","Expense","Lunch","Food","","","MYR","12.50","","","Oat"\r\n'
  const fromV2=importCSV(initial(),v2).expenses[0]
  assert.deepEqual([fromV2.paymentId,fromV2.claim,fromV2.amount,fromV2.note],[null,null,1250,'Oat'])
})

import {dueItems,nextDate,ruleFrom,settle} from '../src/lib/recurring.js'
test('recurring items: dates keep their day, due items need a confirm, rules validate and migrate from v12',()=>{
  const rule=f=>({frequency:f,start:'2026-01-31'})
  assert.deepEqual(['2026-01-31','2026-02-28','2026-03-31'].map(d=>nextDate(rule('monthly'),d)),['2026-02-28','2026-03-31','2026-04-30'])
  assert.equal(nextDate(rule('monthly'),'2026-12-31'),'2027-01-31')
  assert.equal(nextDate(rule('weekly'),'2026-12-29'),'2027-01-05')
  assert.equal(nextDate({frequency:'yearly',start:'2028-02-29'},'2028-02-29'),'2029-02-28')
  assert.equal(nextDate({frequency:'yearly',start:'2028-02-29'},'2031-02-28'),'2032-02-29')
  const old=legacy(initial()); old.version=12
  delete old.recurring
  const data=restore(JSON.stringify(old))
  assert.equal(data.version,16); assert.deepEqual(data.recurring,[])
  data.accounts.push({version:4,id:'bank',name:'Bank',currency:'MYR',opening:0,paymentIds:[],type:'bank',archived:false,portfolio:'',updateEvery:7},{version:4,id:'cash',name:'Cash',currency:'MYR',opening:0,paymentIds:[],type:'cash',archived:false,portfolio:'',updateEvery:7})
  const rent={version:5,accountId:'bank',paymentId:null,claim:{mode:'full',expected:120000,received:null},time:'09:00',id:'e',name:'Rent',currency:'MYR',amount:120000,date:'2026-10-31',categoryId:data.categories[3].id,note:''}
  data.expenses.push(rent)
  const r=ruleFrom('expense',rent,'monthly')
  assert.deepEqual([r.next,r.time,r.entry.name,'claim' in r.entry,'id' in r.entry],['2026-11-30','09:00','Rent',false,false])
  data.recurring.push(r)
  assert.deepEqual(restore(JSON.stringify(data)),data)
  assert.ok(accountInUse({...data,expenses:[]},'bank'))
  // Due on 30 Nov and 31 Dec; nothing is added until confirmed.
  assert.deepEqual(dueItems(data,'2026-12-31').map(i=>i.date),['2026-11-30','2026-12-31'])
  assert.deepEqual(dueItems({...data,recurring:[{...r,paused:true}]},'2026-12-31'),[])
  assert.equal(data.expenses.length,1)
  settle(data,r.id,'2026-11-30',true,125000)
  assert.deepEqual(data.expenses.map(e=>[e.date,e.amount,e.claim]).slice(1),[['2026-11-30',125000,null]])
  assert.equal(r.entry.amount,120000)
  settle(data,r.id,'2026-12-31',false)
  assert.equal(data.expenses.length,2); assert.equal(r.next,'2027-01-31')
  assert.throws(()=>settle(data,r.id,'2026-12-31',true),/already handled/)
  validate(data)
  // Transfers repeat too; the amount received follows the amount sent within one currency.
  const t={version:3,id:'t',from:'bank',to:'cash',amount:5000,received:5000,date:'2026-12-01',time:''}
  data.transfers.push(t); const tr=ruleFrom('transfer',t,'weekly'); data.recurring.push(tr)
  settle(data,tr.id,'2026-12-08',true,6000)
  assert.deepEqual([data.transfers[1].amount,data.transfers[1].received],[6000,6000])
  validate(data)
  // A rule must point at real records and keep its next date after its start.
  for(const bad of [{frequency:'daily'},{next:'2026-10-01'},{paused:'no'},{entry:{...r.entry,categoryId:'gone'}},{entry:{...r.entry,id:'x'}}]) {
    assert.throws(()=>validate({...data,recurring:[{...r,...bad}]}))
  }
})

test('v13 accounts remind weekly; an investment can remind monthly, quarterly, yearly or never',()=>{
  const old=legacy(initial()); old.version=13
  old.accounts=['bank','epf'].map(id=>({version:3,id,name:id,currency:'MYR',opening:100000,paymentIds:[],type:id==='epf'?'investment':'bank',archived:false,portfolio:''}))
  const data=restore(JSON.stringify(old))
  assert.equal(data.version,16)
  assert.deepEqual(data.accounts.map(a=>[a.version,a.updateEvery]),[[4,7],[4,7]])
  assert.deepEqual(restore(JSON.stringify(data)),data)
  data.adjustments.push({version:2,id:'u',accountId:'epf',amount:5000,date:'2026-11-01',time:''})
  const due=(days,today)=>valuationsDue({...data,accounts:[data.accounts[0],{...data.accounts[1],updateEvery:days}]},today)
  assert.deepEqual(due(7,'2026-12-08'),['epf'])
  assert.deepEqual([due(30,'2026-11-30'),due(30,'2026-12-01')],[[],['epf']])
  assert.deepEqual([due(91,'2027-01-30'),due(91,'2027-01-31')],[[],['epf']])
  assert.deepEqual([due(365,'2027-10-31'),due(365,'2027-11-01')],[[],['epf']])
  assert.deepEqual(due(0,'2030-01-01'),[])
  // Never asks even before the first update.
  assert.deepEqual(valuationsDue({...data,adjustments:[],accounts:[data.accounts[0],{...data.accounts[1],updateEvery:0}]},'2026-12-08'),[])
  for(const bad of [14,'7',null,undefined]) assert.throws(()=>validate({...data,accounts:[data.accounts[0],{...data.accounts[1],updateEvery:bad}]}))
})
import {rulesUsingAccount} from '../src/lib/recurring.js'
test('recurring items that use an account: active rules only, by account, from or to',()=>{
  const rule=(id,entry,paused=false)=>({version:1,id,kind:'transfer',frequency:'monthly',start:'2026-01-01',next:'2026-02-01',time:'09:00',paused,entry})
  const data={recurring:[rule('a',{accountId:'card'}),rule('b',{from:'bank',to:'card'}),rule('c',{from:'card',to:'bank'},true),rule('d',{from:'bank',to:'cash'})]}
  assert.deepEqual(rulesUsingAccount(data,'card').map(r=>r.id),['a','b'])
  assert.deepEqual(rulesUsingAccount(data,'cash').map(r=>r.id),['d'])
  assert.deepEqual(rulesUsingAccount({},'card'),[])
})
import {change,comparisonWindows,periodStats,priorAmounts,spendingSeries} from '../src/lib/analytics.js'
test('analytics: comparison windows, stats, spending by day and changes per category',()=>{
  const e=(id,date,amount,categoryId='food',extra={})=>({version:5,id,name:id,currency:'MYR',amount,date,time:'',categoryId,note:'',paymentId:null,accountId:null,claim:null,...extra})
  const march={kind:'month',start:'2026-03-01',end:'2026-03-31'}
  assert.deepEqual(comparisonWindows(march,'2026-03-10'),{current:{start:'2026-03-01',end:'2026-03-10'},prior:{start:'2026-02-01',end:'2026-02-10'}})
  assert.deepEqual(comparisonWindows(march,'2026-05-01').prior,{start:'2026-02-01',end:'2026-02-28'})
  assert.deepEqual(comparisonWindows({kind:'custom',start:'2026-03-11',end:'2026-03-20'},'2026-05-01').prior,{start:'2026-03-01',end:'2026-03-10'})
  const list=[e('a','2026-03-02',1000),e('b','2026-03-05',2500,'bus'),e('c','2026-03-05',500),e('d','2026-02-05',1000),e('e','2026-02-20',9000),
    e('claimed','2026-03-06',800,'food',{claim:{mode:'full',expected:800,received:800}}),{...e('usd','2026-03-03',99),currency:'USD'}]
  const stats=periodStats(list,'MYR',march,'2026-03-10')
  assert.equal(stats.total,4000n); assert.equal(stats.count,3); assert.equal(stats.days,10); assert.equal(stats.dailyAverage,400n); assert.equal(stats.largest.id,'b')
  const series=spendingSeries(list,'MYR',march)
  assert.equal(series.unit,'day'); assert.equal(series.points.length,31)
  assert.deepEqual(series.points[4],{key:'2026-03-05',amount:3000n}); assert.equal(series.points[0].amount,0n)
  const year=spendingSeries(list,'MYR',{kind:'custom',start:'2026-01-15',end:'2026-03-31'})
  assert.equal(year.unit,'month'); assert.deepEqual(year.points.map(p=>p.amount),[0n,10000n,4000n])
  const prior=priorAmounts(list,'MYR','categoryId',march,'2026-03-10')
  assert.deepEqual([...prior],[['food',1000n]])
  assert.deepEqual(change(1500n,1000n),{kind:'up',percent:50}); assert.deepEqual(change(500n,1000n),{kind:'down',percent:-50})
  assert.deepEqual(change(2500n,undefined),{kind:'new'}); assert.deepEqual(change(1000n,1000n),{kind:'same',percent:0})
})
import {sliceAt,spanOf} from '../src/lib/analytics.js'
test('analytics picks: a bar covers a day or a whole month; a donut angle finds its slice',()=>{
  assert.deepEqual(spanOf('2026-12-05'),{start:'2026-12-05',end:'2026-12-05'})
  assert.deepEqual(spanOf('2024-02'),{start:'2024-02-01',end:'2024-02-29'})
  const slices=[{id:'a',percent:50},{id:'b',percent:30},{id:'c',percent:20}]
  assert.equal(sliceAt(slices,0).id,'a'); assert.equal(sliceAt(slices,179).id,'a'); assert.equal(sliceAt(slices,181).id,'b')
  assert.equal(sliceAt(slices,300).id,'c'); assert.equal(sliceAt(slices,-10).id,'c'); assert.equal(sliceAt([],90),null)
})

test('net worth by month: entries move it in their month, currencies stay apart, archived accounts are left out',async()=>{
  const {firstActiveMonth,monthsBetween,netWorthSeries}=await import('../src/lib/accounts.js')
  assert.deepEqual(monthsBetween('2025-11','2026-02'),['2025-11','2025-12','2026-01','2026-02'])
  assert.deepEqual(monthsBetween('2026-03','2026-03'),['2026-03'])
  const data=initial(), food=data.categories[0].id
  const account=(id,currency,opening,type='bank',archived=false)=>({version:4,id,name:id,currency,opening,paymentIds:[],type,archived,portfolio:'',updateEvery:7})
  data.accounts=[account('bank','MYR',100000),account('card','MYR',-20000,'credit'),account('fund','MYR',50000,'investment'),account('sgd','SGD',0),account('old','MYR',999999,'bank',true)]
  data.expenses.push({version:5,accountId:'card',paymentId:null,claim:{mode:'partial',expected:2000,received:1500},time:'',id:'e',name:'Lunch',currency:'MYR',amount:4000,date:'2026-11-15',categoryId:food,note:''})
  data.deposits.push({version:2,id:'d',accountId:'bank',source:'Pay',amount:300000,date:'2026-12-01',time:''},{version:2,id:'x',accountId:'old',source:'Old',amount:5,date:'2025-01-01',time:''})
  data.transfers.push({version:3,id:'t',from:'bank',to:'sgd',amount:30000,received:9000,date:'2026-12-02',time:''})
  data.adjustments.push({version:2,id:'v',accountId:'fund',amount:-7000,date:'2026-10-31',time:''})
  validate(data)
  // The archived account's entry in 2025 does not set the start.
  assert.equal(firstActiveMonth(data,'2026-12'),'2026-10')
  assert.equal(firstActiveMonth({...data,adjustments:[],expenses:[],deposits:[],transfers:[]},'2026-12'),'2026-12')
  const series=netWorthSeries(data,monthsBetween('2026-09','2026-12'))
  assert.deepEqual([...series.keys()].sort(),['MYR','SGD'])
  // Opening 130000; Oct value update -7000; Nov lunch -4000 with 1500 back; Dec pay +300000 and 30000 sent to SGD.
  assert.deepEqual(series.get('MYR').map(p=>[p.month,p.value]),[['2026-09',130000n],['2026-10',123000n],['2026-11',120500n],['2026-12',390500n]])
  assert.deepEqual(series.get('SGD').map(p=>p.value),[0n,0n,0n,9000n])
  // The last month matches the total on the Accounts tab.
  const {netWorth}=await import('../src/lib/accounts.js')
  assert.equal(series.get('MYR').at(-1).value,netWorth(data).net.get('MYR'))
})

import {calendarWeeks,shadeStep} from '../src/lib/analytics.js'
test('spending calendar: weeks start on the locale day, leap Februaries and ranges across months fit',()=>{
  // December 2026 starts on a Tuesday.
  const dec={start:'2026-12-01',end:'2026-12-31'}
  const monday=calendarWeeks(dec,1)
  assert.deepEqual(monday[0],[null,'2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-06'])
  assert.deepEqual(monday.at(-1),['2026-12-28','2026-12-29','2026-12-30','2026-12-31',null,null,null])
  assert.equal(monday.length,5)
  const sunday=calendarWeeks(dec,0)
  assert.deepEqual(sunday[0],[null,null,'2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05'])
  assert.equal(sunday.flat().filter(Boolean).length,31)
  // November 2026 starts on a Sunday: no padding with Sunday weeks, six blanks with Monday weeks.
  assert.equal(calendarWeeks({start:'2026-11-01',end:'2026-11-30'},0)[0][0],'2026-11-01')
  assert.deepEqual(calendarWeeks({start:'2026-11-01',end:'2026-11-30'},1)[0],[null,null,null,null,null,null,'2026-11-01'])
  // February 2028 has 29 days.
  const feb=calendarWeeks({start:'2028-02-01',end:'2028-02-29'},1).flat().filter(Boolean)
  assert.equal(feb.length,29); assert.equal(feb.at(-1),'2028-02-29')
  // A custom range across two months keeps every day once, in order.
  const span=calendarWeeks({start:'2026-11-20',end:'2026-12-10'},1).flat().filter(Boolean)
  assert.equal(span.length,21); assert.equal(span[0],'2026-11-20'); assert.equal(span.at(-1),'2026-12-10')
  assert.ok(calendarWeeks({start:'2026-11-20',end:'2026-12-10'},1).every(week=>week.length===7))
  // Shades: nothing is 0, the top day is 5, small days still show.
  assert.equal(shadeStep(0n,100n),0); assert.equal(shadeStep(100n,100n),5)
  assert.equal(shadeStep(1n,100n),1); assert.equal(shadeStep(41n,100n),3); assert.equal(shadeStep(5n,0n),0)
})

import {median,monthForecast,monthProgress,nameKey,recurringSuggestions,unusualCategories} from '../src/lib/insights.js'
const spend=(id,date,amount,categoryId='food',extra={})=>({version:5,id,name:id,currency:'MYR',amount,date,time:'',categoryId,note:'',paymentId:null,accountId:null,claim:null,...extra})
test('insights: the month projection adds the usual rest of the month, not a stretched pace',()=>{
  assert.equal(median([3n,1n,2n]),2n); assert.equal(median([1n,2n,3n,10n]),2n); assert.equal(median([]),0n)
  assert.deepEqual(monthProgress('2026-12','2026-12-09'),{days:31,day:9,complete:false})
  assert.deepEqual(monthProgress('2028-02','2028-03-01'),{days:29,day:29,complete:true})
  assert.equal(monthProgress('2027-01','2026-12-09'),null)
  const rows=[]
  ;[100,200,300,400,500,600].forEach((later,i)=>{const m='2026-'+String(6+i).padStart(2,'0'); rows.push(spend('rent'+i,m+'-03',1000),spend('later'+i,m+'-20',later))})
  rows.push(spend('rent','2026-12-03',1000),spend('laptop','2026-12-05',4000),spend('sgd','2026-12-05',999,'food',{currency:'SGD'}))
  // A full reimbursement costs nothing.
  rows.push(spend('paid back','2026-12-06',700,'food',{claim:{mode:'full',expected:700,received:700}}))
  const f=monthForecast(rows,'MYR','2026-12','2026-12-09')
  assert.equal(f.soFar,5000n); assert.equal(f.projected,5350n); assert.equal(f.typical,1350n); assert.equal(f.hasHistory,true)
  const past=monthForecast(rows,'MYR','2026-11','2026-12-09')
  assert.equal(past.complete,true); assert.equal(past.projected,past.soFar)
  assert.equal(monthForecast(rows,'SGD','2026-12','2026-12-09').hasHistory,false)
})
test('insights: unusual categories compare the same days of earlier months',()=>{
  const rows=[]
  for(let m=6;m<12;m++) {const k='2026-'+String(m).padStart(2,'0'); rows.push(spend('f'+m,k+'-05',1000),spend('late'+m,k+'-25',5000),spend('b'+m,k+'-05',300,'bus'))}
  rows.push(spend('f','2026-12-05',1100),spend('feast','2026-12-06',2000),spend('b','2026-12-05',310,'bus'),spend('shoes','2026-12-07',4000,'shop'),spend('tiny','2026-12-07',10,'misc'))
  const found=unusualCategories(rows,'MYR','2026-12','2026-12-09')
  assert.deepEqual(found.map(x=>x.categoryId),['shop','food'])
  assert.equal(found[0].times,null); assert.equal(found[1].usual,1000n); assert.equal(found[1].times,3.1)
  assert.deepEqual(unusualCategories(rows,'MYR','2027-01','2026-12-09'),[])
})
test('insights: regular expenses not yet recurring are suggested, dismissed and stale ones are not',()=>{
  const rows=[]
  for(let m=7;m<13;m++) rows.push(spend('Streaming','2026-'+String(m).padStart(2,'0')+'-03',5490,'bills'))
  for(let m=7;m<12;m++) rows.push(spend('Phone bill','2026-'+String(m).padStart(2,'0')+'-15',m%2?8800:9300,'bills'))
  for(const d of ['11-07','11-14','11-21','11-28','12-05']) rows.push(spend('gym class!','2026-'+d,3000,'other'))
  for(const [a,d] of [[900,'10-01'],[2500,'11-01'],[1200,'12-01']]) rows.push(spend('Lunch','2026-'+d,a))
  for(let m=9;m<13;m++) rows.push(spend('Rent','2026-'+String(m).padStart(2,'0')+'-01',150000,'bills'))
  for(let m=1;m<6;m++) rows.push(spend('Old app','2026-0'+m+'-10',1000,'bills'))
  const rules=[{kind:'expense',entry:{name:'rent'}}]
  const found=recurringSuggestions(rows,rules,'MYR','2026-12-09')
  assert.deepEqual(found.map(x=>[x.name,x.frequency,x.count]),[['Phone bill','monthly',5],['Streaming','monthly',6],['gym class!','weekly',5]])
  assert.equal(found[0].typical,8800n); assert.equal(found[0].key,'MYR|phone bill')
  assert.equal(nameKey('  Gym   Class!! '),'gym class')
  assert.deepEqual(recurringSuggestions(rows,rules,'MYR','2026-12-09',['MYR|phone bill']).map(x=>x.name),['Streaming','gym class!'])
  assert.deepEqual(recurringSuggestions(rows,rules,'SGD','2026-12-09'),[])
})

test('themes: Paper Ledger is a valid appearance setting and survives a JSON backup',()=>{
  const data=initial(); data.settings.theme='Paper Ledger'
  assert.equal(restore(JSON.stringify(validate(data))).settings.theme,'Paper Ledger')
  assert.throws(()=>validate({...data,settings:{...data.settings,theme:'Paper'}}),/appearance/)
})

import {currenciesInUse,inCurrency} from '../src/lib/ledger.js'
test('currencies in use and the title bar currency filter',()=>{
  const data={...initial(),expenses:[{id:'e1',name:'Lunch',amount:1200,currency:'MYR',categoryId:'food',date:'2026-12-01',time:''},
      {id:'e2',name:'Taxi',amount:500,currency:'SGD',categoryId:'food',date:'2026-12-02',time:''}],
    accounts:[{id:'a1',name:'Bank',currency:'MYR'},{id:'a2',name:'Wallet',currency:'JPY'}],
    deposits:[{id:'d1',accountId:'a2',amount:1000,date:'2026-12-03',source:'Pay'}],
    transfers:[{id:'t1',from:'a1',to:'a2',amount:1000,received:3300,date:'2026-12-04'}]}
  assert.deepEqual(currenciesInUse(data),['JPY','MYR','SGD'])
  assert.deepEqual(currenciesInUse({expenses:[],accounts:[]}),[])
  const entries=activityEntries(data), ids=code=>entries.filter(e=>inCurrency(e,code)).map(e=>e.record.id).sort()
  assert.deepEqual(ids(''),['d1','e1','e2','t1'])
  assert.deepEqual(ids('MYR'),['e1','t1'])
  assert.deepEqual(ids('JPY'),['d1','t1'])
  assert.deepEqual(ids('SGD'),['e2'])
})

test('themes: Native iOS Financial, Paper Ledger, Fuji and Sunset are valid appearance settings and survive a JSON backup',()=>{
  for(const theme of ['Native iOS Financial','Paper Ledger','Fuji','Sunset']) {
    const data=initial(); data.settings.theme=theme
    assert.equal(restore(JSON.stringify(validate(data))).settings.theme,theme)
  }
})

import {convert,canConvert,parseRate,setRate,rebase,fromFrankfurter,convertedData,original,isConverted,ORIGINAL} from '../src/lib/rates.js'
test('exchange rates: typed rates, conversion in minor units, rebasing and the online reply',()=>{
  assert.equal(parseRate(' 4,4210 '),'4.421'); assert.equal(parseRate('10'),'10')
  for(const bad of ['0','-1','abc','1e3','','0.000']) assert.throws(()=>parseRate(bad))
  let rates={base:'MYR',values:{}}
  rates=setRate(rates,'USD','4.42','2026-12-10'); rates=setRate(rates,'JPY','0.0295','2026-12-10'); rates=setRate(rates,'KWD','14.4','2026-12-10')
  assert.deepEqual(rates.values.USD,{rate:'4.42',date:'2026-12-10',source:'manual'})
  // USD 10.00 -> MYR 44.20; MYR 44.20 -> USD 10.00; JPY has no minor unit, KWD has three.
  assert.equal(convert(1000,'USD','MYR',rates),4420)
  assert.equal(convert(4420,'MYR','USD',rates),1000)
  assert.equal(convert(1000,'JPY','MYR',rates),2950)
  assert.equal(convert(1000,'USD','JPY',rates),1498)
  assert.equal(convert(1000,'USD','KWD',rates),3069)
  assert.equal(convert(-1000,'USD','MYR',rates),-4420)
  assert.equal(convert(1,'MYR','USD',rates),0)
  assert.equal(convert(500,'SGD','MYR',rates),null)
  assert.equal(canConvert(rates,'SGD','SGD'),true); assert.equal(canConvert(rates,'SGD','MYR'),false)
  assert.deepEqual(Object.keys(setRate(rates,'USD','','2026-12-10').values),['JPY','KWD'])
  // A new base keeps every conversion the same.
  const usd=rebase(rates,'USD')
  assert.equal(usd.base,'USD'); assert.equal(usd.values.USD,undefined)
  assert.equal(convert(1000,'USD','MYR',usd),4420); assert.equal(convert(1000,'JPY','MYR',usd),2950)
  assert.deepEqual(rebase(rates,'SGD'),rates)
  // Frankfurter answers in units per 1 base; Recorder keeps 1 unit in the base.
  const {rates:online,missing}=fromFrankfurter(rates,{amount:1,base:'MYR',date:'2026-12-09',rates:{USD:0.25,EUR:0.2}},['MYR','USD','VND'])
  assert.deepEqual(online.values.USD,{rate:'4',date:'2026-12-09',source:'ecb'})
  assert.deepEqual(missing,['VND'])
  assert.equal(online.values.JPY.source,'manual')
  assert.throws(()=>fromFrankfurter(rates,{base:'USD',date:'2026-12-09',rates:{}},['USD']))
})
test('converted view: every amount shown in one currency, edits reach the stored record, no rate stays out',()=>{
  const data=initial(); data.settings.enabled.push('USD','THB')
  data.settings.rates={base:'MYR',values:{USD:{rate:'4.5',date:'2026-12-10',source:'manual'}}}
  const cat=data.categories[0].id
  data.expenses.push({version:5,id:'u',name:'Book',amount:2000,currency:'USD',categoryId:cat,date:'2026-12-01',time:'',note:'',paymentId:null,accountId:null,claim:{mode:'partial',expected:1000,received:null}},
    {version:5,id:'m',name:'Lunch',amount:1500,currency:'MYR',categoryId:cat,date:'2026-12-01',time:'',note:'',paymentId:null,accountId:null,claim:null},
    {version:5,id:'t',name:'Tuk tuk',amount:10000,currency:'THB',categoryId:cat,date:'2026-12-01',time:'',note:'',paymentId:null,accountId:null,claim:null})
  data.accounts.push({version:4,id:'card',name:'Card',currency:'USD',opening:10000,paymentIds:[],type:'bank',archived:false,portfolio:'',updateEvery:7},
    {version:4,id:'bank',name:'Bank',currency:'MYR',opening:0,paymentIds:[],type:'bank',archived:false,portfolio:'',updateEvery:7})
  data.transfers.push({version:3,id:'x',from:'card',to:'bank',amount:1000,received:4400,date:'2026-12-02',time:''})
  validate(data)
  const view=convertedData(data,'MYR')
  assert.deepEqual(view.expenses.map(e=>[e.id,e.currency,e.amount]),[['u','MYR',9000],['m','MYR',1500],['t','THB',10000]])
  assert.equal(view.expenses[0].claim.expected,4500)
  assert.equal(original(view.expenses[0]),data.expenses[0]); assert.equal(original(view.expenses[1]),data.expenses[1])
  assert.equal(isConverted(view.expenses[0]),true); assert.equal(isConverted(view.expenses[1]),false)
  assert.equal(JSON.stringify(view.expenses[0]).includes('ORIGINAL'),false)
  assert.deepEqual([view.accounts[0].currency,view.accounts[0].opening],['MYR',45000])
  assert.deepEqual([view.transfers[0].amount,view.transfers[0].received],[4500,4400])
  assert.equal(view.transfers[0][ORIGINAL],data.transfers[0])
  // Stored data is untouched.
  assert.deepEqual([data.expenses[0].amount,data.expenses[0].currency,data.accounts[0].opening],[2000,'USD',10000])
})
test('v14 ledgers gain empty exchange rates based on the default currency; bad rates are rejected',()=>{
  const old=legacyFixture(); old.version=14; old.settings.currency='USD'
  const data=restore(JSON.stringify(old))
  assert.equal(data.version,16); assert.equal(data.settings.version,6)
  assert.deepEqual(data.settings.rates,{base:'USD',values:{}})
  data.settings.rates.values.MYR={rate:'0.22',date:'2026-12-10',source:'ecb'}
  assert.deepEqual(restore(JSON.stringify(data)),data)
  for(const bad of [{rate:'0',date:'2026-12-10',source:'manual'},{rate:'abc',date:'2026-12-10',source:'manual'},{rate:'1',date:'soon',source:'manual'},{rate:'1',date:'2026-12-10',source:'web'}]) {
    const probe=structuredClone(data); probe.settings.rates.values.MYR=bad
    assert.throws(()=>validate(probe))
  }
  const self=structuredClone(data); self.settings.rates.values.USD={rate:'1',date:'2026-12-10',source:'manual'}
  assert.throws(()=>validate(self))
})

test('retired themes: a ledger or backup using retired theme falls back to the default theme',()=>{
  for(const theme of ['Gold Leaf','Ultramarine','Ember','Ivory & Cobalt','Clay','Blue','Graphite & Mint','Sage & Linen','Comic pop','Tangerine','Clear']) {
    const data=initial(); data.settings.theme=theme
    assert.throws(()=>validate(structuredClone(data)))
    const restored=restore(JSON.stringify(data))
    assert.equal(restored.settings.theme,'Teal')
    assert.deepEqual(restored.expenses,data.expenses)
  }
})

import {conversionTarget,convertedPurchase} from '../src/lib/accounts.js'
test('paying in MYR from an SGD account: one save makes the transfer and the expense, rate from the two amounts',()=>{
  const data=initial()
  const acct=(id,currency)=>({version:4,id,name:id,currency,opening:10000,paymentIds:[],type:'bank',archived:false,portfolio:'',updateEvery:7})
  data.accounts.push({...acct('asb','MYR'),type:'investment'},acct('wiseSG','SGD'),acct('wiseMY','MYR'),acct('maybank','MYR'))
  assert.equal(conversionTarget(data,'wiseSG','MYR'),'wiseMY','never converts into an investment')
  data.transfers.push({version:3,id:'t0',from:'wiseSG',to:'maybank',amount:100,received:320,date:'2026-12-01',time:''})
  assert.equal(conversionTarget(data,'wiseSG','MYR'),'maybank')
  assert.equal(conversionTarget(data,'wiseSG','JPY'),null)
  const expense={version:5,id:'e1',name:'Grab',amount:700,currency:'MYR',categoryId:data.categories[0].id,date:'2026-12-10',time:'22:18',note:'',paymentId:null,accountId:null,claim:null}
  const {transfer,expense:spent}=convertedPurchase(data,expense,'wiseSG','wiseMY',219)
  assert.deepEqual([transfer.from,transfer.to,transfer.amount,transfer.received,transfer.date,transfer.time],['wiseSG','wiseMY',219,700,'2026-12-10','22:18'])
  assert.equal(spent.accountId,'wiseMY')
  data.transfers.push(transfer); data.expenses.push(spent); validate(data)
  // Wise SG pays SGD 2.19; Wise MY is untouched overall; the spending is MYR 7.00.
  const b=balances(data)
  assert.deepEqual([b.get('wiseSG'),b.get('wiseMY')],[10000n-100n-219n,10000n])
  assert.throws(()=>convertedPurchase(data,expense,'wiseSG','wiseMY',0))
  assert.throws(()=>convertedPurchase(data,expense,'wiseSG','wiseSG',219))
  assert.throws(()=>convertedPurchase(data,expense,'wiseMY','maybank',219))
})

import {paysIn} from '../src/lib/model.js'
test('v15 payment types gain a currency from how they were used; any currency otherwise',()=>{
  const old=initial(); old.version=15
  old.paymentTypes=old.paymentTypes.map(({currency,...p})=>({...p,version:1}))
  const [cash,debit,credit]=old.paymentTypes, cat=old.categories[0].id
  const e=(id,currency,paymentId)=>({version:5,id,name:id,amount:100,currency,categoryId:cat,date:'2026-12-01',time:'',note:'',paymentId,accountId:null,claim:null})
  old.expenses.push(e('a','MYR',cash.id),e('b','MYR',cash.id),e('c','MYR',debit.id),e('d','SGD',debit.id))
  const data=restore(JSON.stringify(old))
  assert.equal(data.version,16)
  assert.deepEqual(data.paymentTypes.slice(0,3).map(p=>[p.name,p.version,p.currency]),[['Cash',2,'MYR'],['Debit card',2,null],['Credit card',2,null]])
  assert.deepEqual(restore(JSON.stringify(data)),data)
  assert.equal(paysIn(data.paymentTypes[0],'MYR'),true); assert.equal(paysIn(data.paymentTypes[0],'SGD'),false)
  assert.equal(paysIn(data.paymentTypes[1],'SGD'),true); assert.equal(paysIn(undefined,'SGD'),true)
  const bad=structuredClone(data); bad.paymentTypes[0].currency='JPY'
  assert.throws(()=>validate(bad))
  const fine=structuredClone(data); fine.paymentTypes[0].currency='SGD'; validate(fine)
})

import {byUse} from '../src/lib/ledger.js'
test('choices are ordered by how often they were used, ties keep their order', () => {
  const items=[{id:'a'},{id:'b'},{id:'c'},{id:'d'}]
  assert.deepEqual(byUse(items,['c','b','c',null,'','x']).map(i=>i.id),['c','b','a','d'])
  assert.deepEqual(byUse(items,[]).map(i=>i.id),['a','b','c','d'])
})

import {evaluate,minorUnits,sumText,isSum} from '../src/lib/calc.js'
test('keypad sums: exact arithmetic, × and ÷ first, rounded once to the currency minor unit',()=>{
  assert.equal(sumText('12.50+8','MYR'),'20.50')
  assert.equal(sumText('12.5+8×2','MYR'),'28.50')
  assert.equal(sumText('100÷3','MYR'),'33.33')
  assert.equal(sumText('200÷3','MYR'),'66.67')
  assert.equal(sumText('0.1+0.2','USD'),'0.30')
  assert.equal(sumText('1000÷3','JPY'),'333')
  assert.equal(sumText('1÷8','KWD'),'0.125')
  assert.equal(sumText('10−2.5','MYR'),'7.50')
  assert.equal(sumText('12+','MYR'),'12.00')
  assert.equal(sumText('7','MYR'),'7.00')
  assert.equal(sumText('.5','MYR'),'0.50')
  assert.equal(minorUnits('0.005','MYR'),1n)
  assert.deepEqual(evaluate('1÷3'),{n:1n,d:3n})
  assert.throws(()=>sumText('5÷0','MYR'))
  assert.throws(()=>sumText('5−5','MYR'))
  assert.throws(()=>sumText('2−5','MYR'))
  assert.throws(()=>sumText('','MYR'))
  assert.throws(()=>sumText('+5','MYR'))
  assert.throws(()=>sumText('5++3','MYR'))
  assert.throws(()=>sumText('5a','MYR'))
  assert.throws(()=>sumText('99999999999999999','MYR'))
  assert.ok(isSum('12+3')); assert.ok(!isSum('12.50'))
})

import {inkOn,paymentColors} from '../src/lib/model.js'
test('text on a payment colour is white on dark colours and dark on light ones',()=>{
  for(const color of paymentColors) assert.equal(inkOn(color),'#ffffff')
  for(const color of ['#ffffff','#ffd60a','#7fd4ff']) assert.equal(inkOn(color),'#17212b')
  assert.equal(inkOn('#000000'),'#ffffff')
})
test('dates read one way, with the year only for other years',async()=>{
  const {dayHeading,dayShort}=await import('../src/lib/dates.js')
  assert.equal(dayShort('2026-12-22','2026-12-31','en-GB'),'22 Dec')
  assert.equal(dayShort('2025-12-22','2026-12-31','en-GB'),'22 Dec 2025')
  assert.match(dayHeading('2026-12-22','2026-12-31','en-GB'),/^Tue,? 22 Dec$/)
  assert.match(dayHeading('2026-12-22','2027-01-01','en-GB'),/^Tue,? 22 Dec 2026$/)
})
