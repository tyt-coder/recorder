// The note and claim of an expense, kept in the amount box: an icon each beside the name, and a line
// that opens beneath it. One is open at a time; a filled icon means the expense has that note or
// claim, open or not. The rows above ride up and down with the change instead of jumping.
import {amount,check,decimal} from '../lib/model.js'
import {isSum,sumText} from '../lib/calc.js'
import {glide} from './glide.js'
import {reduced} from './motion.js'

const timing={duration:320,easing:'cubic-bezier(.32,.72,0,1)'}

// Runs `change`, which makes the box taller or shorter, then moves everything above from where it
// was. Only positions are animated, so a field being typed in is never hidden or squeezed, which
// would cost it its caret on iPhone.
function rider(form) {
  const card=form.querySelector('.amount-card'), fields=form.querySelector('.expense-fields')
  const rows=[...form.querySelectorAll('.pay-row,.entry-chips,.amount-card > *')]
  const edge=()=>parseFloat(getComputedStyle(card,'::after').top) || 0
  let running=[]
  return change=>{
    const shown=card.getClientRects().length>0 && !reduced()
    const visible=rows.filter(row=>row.getClientRects().length)
    const before=visible.map(row=>row.getBoundingClientRect().top), top=shown?card.getBoundingClientRect().top+edge():0
    for(const motion of running) motion.cancel()
    running=[]
    change()
    if(!shown) return
    const run=(el,frames,options)=>running.push(el.animate(frames,{...timing,...options}))
    visible.forEach((row,i)=>{
      const by=before[i]-row.getBoundingClientRect().top
      if(row.getClientRects().length && Math.abs(by)>.5) run(row,{translate:['0 '+by+'px','0 0']})
    })
    for(const row of rows) if(!visible.includes(row) && row.getClientRects().length) run(row,{opacity:[.02,1]})
    const by=top-card.getBoundingClientRect().top-edge()
    if(Math.abs(by)<=.5) return
    for(const [part,rest] of [['::after',edge()],['::before',parseFloat(getComputedStyle(card,'::before').top)]])
      run(card,{top:[rest+by+'px',rest+'px']},{pseudoElement:part})
    // Shrinking uncovers categories: let them appear only as the rows leave them.
    if(by<0) run(fields,{clipPath:['inset(0 0 '+-by+'px 0)','inset(0 0 0 0)']})
  }
}

export function expenseExtras(form,{pad,tick}) {
  const f=form.elements, $=selector=>form.querySelector(selector), ride=rider(form)
  const modes=$('#claimModes')
  const panels={note:$('#noteLine'),claim:$('#claimLines')}, icons={note:$('#noteIcon'),claim:$('#claimIcon')}
  const has={note:()=>!!f.note.value.trim(),claim:()=>!!f.claimMode.value}
  const names={note:'note',claim:'claim'}
  // The amount claimed in full, and what "received" was filled with, so it follows a changed amount.
  const claimable=()=>f.claimMode.value==='full'?total():f.expected.value
  let filled=null
  function total() {
    const text=f.amount.value.trim()
    try {return isSum(text)?sumText(text,f.currency.value):text} catch {return ''}
  }
  function sync() {
    const mode=f.claimMode.value
    for(const button of modes.querySelectorAll('button')) button.setAttribute('aria-pressed',String(button.dataset.mode===mode))
    f.expected.disabled=mode!=='partial'
    if(mode==='full') f.expected.value=total()
    if(f.claimed.checked && f.received.value===filled) f.received.value=filled=claimable()
    $('#receivedField').hidden=!f.claimed.checked
    for(const key in icons) {
      icons[key].classList.toggle('has',has[key]())
      icons[key].setAttribute('aria-expanded',String(!panels[key].hidden))
      icons[key].setAttribute('aria-label',(has[key]()?'Edit ':'Add ')+names[key])
    }
    if(!panels.claim.hidden) glide(modes)
  }
  // The note grows with its text, up to four lines, then scrolls.
  function fit() {
    if(!f.note.clientWidth) return
    const old=f.note.offsetHeight
    f.note.style.height='auto'
    const height=Math.min(f.note.scrollHeight,100)
    f.note.style.height=old+'px'
    if(height!==old) ride(()=>{f.note.style.height=height+'px'})
  }
  function open(key) {
    ride(()=>{for(const name in panels) panels[name].hidden=name!==key; sync()})
  }
  function leaveClaim() {pad.focus(f.amount)}
  icons.note.addEventListener('click',()=>{
    tick(); leaveClaim()
    if(!panels.note.hidden) {f.note.blur(); return open(null)}
    open('note'); fit()
    f.note.focus({preventScroll:true})
    const end=f.note.value.length; f.note.setSelectionRange(end,end)
  })
  icons.claim.addEventListener('click',()=>{
    tick()
    if(form.contains(document.activeElement)) document.activeElement.blur()
    if(!panels.claim.hidden) {leaveClaim(); return open(null)}
    // One tap claims it all, the usual case.
    if(!f.claimMode.value) f.claimMode.value='full'
    open('claim')
  })
  modes.addEventListener('click',e=>{
    const mode=e.target.closest('button')?.dataset.mode
    if(!mode || mode===f.claimMode.value) return
    tick(); f.claimMode.value=mode
    if(mode==='partial') f.expected.value=''
    sync(); pad.focus(mode==='partial'?f.expected:f.amount)
  })
  $('#dropClaim').addEventListener('click',()=>{tick(); clear(); leaveClaim(); open(null)})
  function clear() {
    f.claimMode.value=''; f.expected.value=''; f.claimed.checked=false; f.received.value=''; filled=null
  }
  f.claimed.addEventListener('change',()=>{
    f.received.value=filled=f.claimed.checked?claimable():''
    sync()
    if(!f.claimed.checked) pad.focus(f.claimMode.value==='partial'?f.expected:f.amount)
  })
  f.note.addEventListener('input',()=>{fit(); sync()})
  for(const field of [f.amount,f.expected]) field.addEventListener('input',()=>sync())
  f.currency.addEventListener('change',()=>sync())
  new ResizeObserver(()=>fit()).observe(panels.note)
  return {
    // Fills both from an expense (or empties them) and opens the one it has.
    load(e) {
      const c=e?.claim
      clear()
      f.note.value=e?.note ?? ''
      if(c) {
        f.claimMode.value=c.mode; f.expected.value=decimal(c.expected,e.currency)
        f.claimed.checked=c.received!=null
        if(c.received!=null) f.received.value=decimal(c.received,e.currency)
      }
      for(const key in panels) panels[key].hidden=key!==(c?'claim':has.note()?'note':null)
      sync()
    },
    // Puts back a draft exactly as it was typed.
    resume(d) {
      clear()
      f.note.value=d.note; f.claimMode.value=d.claimMode; f.expected.value=d.expected
      f.claimed.checked=d.claimed; f.received.value=d.received
      if(d.claimed && d.received===claimable()) filled=d.received
      for(const key in panels) panels[key].hidden=key!==(d.claimMode?'claim':has.note()?'note':null)
      sync()
    },
    // The claim as stored, from the form's values; `gross` is the expense's amount.
    readClaim(values,gross) {
      if(!values.claimMode) return null
      const partial=values.claimMode==='partial'
      check(!partial || values.expected.trim(),'Enter the amount to claim.')
      check(!values.claimed || values.received.trim(),'Enter the amount received.')
      const expected=partial?amount(values.expected.trim(),values.currency):gross
      const received=values.claimed?amount(values.received.trim(),values.currency):null
      check(expected<=gross && (received??0)<=gross,'Claim amounts cannot exceed the purchase amount.')
      return {mode:values.claimMode,expected,received}
    }
  }
}
