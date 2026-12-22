// The entry keypad: types amounts in place of the iPhone keyboard, with + − × ÷ for quick sums
// ("12.50+8"). It types into whichever registered amount field was tapped last; that field is
// read-only, so the system keyboard stays away. Done and Record are submit buttons of the form:
// Done saves and closes, Record (data-record) saves and starts the next entry. Before the form
// is read, settle() turns any sum into its result (src/lib/calc.js), rounded to the currency.
import {digits} from '../lib/model.js'
import {isSum,operators,sumText} from '../lib/calc.js'

const make=(tag,text,cls)=>{const el=document.createElement(tag); if(text!=null) el.textContent=text; if(cls) el.className=cls; return el}

// `root` receives the keys. `tick` plays the haptic tick. `record` adds the Record key.
export function keypad(root,{tick=()=>{},record=true}={}) {
  const fields=new Map()   // input -> () => currency code
  let target=null
  const keys=[['1'],['2'],['3'],['+','×'],['4'],['5'],['6'],['−','÷'],['7'],['8'],['9'],['record'],['.'],['0'],['back'],['done']]
  root.classList.add('keypad'); root.replaceChildren()
  for(const key of keys) {
    const [k]=key, button=make('button')
    if(k==='done') {button.type='submit'; button.className='key done'; button.textContent='Done'}
    else if(k==='record') {button.type='submit'; button.className='key record'; button.dataset.record=''; button.textContent='Record'; button.hidden=!record}
    else {
      button.type='button'; button.className='key'+(key.length>1?' op':'')+(k==='back'?' back':'')
      button.textContent=k==='back'?'⌫':key.join(' ')
      button.setAttribute('aria-label',k==='back'?'Delete':key.length>1?key.join(' or '):k)
      button.addEventListener('click',()=>{tick(); press(key)})
    }
    root.append(button)
  }
  const recordKey=root.querySelector('.record')

  function setTarget(input) {
    target=input
    for(const field of fields.keys()) field.closest('.amount-card,label,.money-input')?.classList.toggle('typing',field===input)
  }
  function show(input) {
    input.dispatchEvent(new Event('input',{bubbles:true}))
    const preview=input.closest('.claim-figure,.amount-card,.big-amount')?.querySelector('.sum-preview')
    if(preview) try {preview.textContent=isSum(input.value)?'= '+sumText(input.value,fields.get(input)()):''} catch {preview.textContent=''}
  }
  function press(key) {
    if(!target) return
    let text=target.value
    const last=text.at(-1), segment=text.split(/[+−×÷]/).at(-1)
    const [k]=key
    if(k==='back') text=text.slice(0,-1)
    else if(key.length>1) {
      // An operator key: a second tap on it swaps + for × (or − for ÷); after a number it adds the first.
      if(!text) return
      if(operators.includes(last)) text=text.slice(0,-1)+(last===key[0]?key[1]:last===key[1]?key[0]:key[0])
      else text+=key[0]
    } else if(k==='.') {
      if(segment.includes('.') || !digits(fields.get(target)())) return
      text+=segment?'.':'0.'
    } else {
      const [,frac]=segment.split('.')
      if(frac!==undefined && frac.length>=digits(fields.get(target)())) return
      if(segment==='0') text=text.slice(0,-1)
      if(text.replace(/[^0-9]/g,'').length>=15) return
      text+=k
    }
    target.value=text; show(target)
  }
  // Typing on a hardware keyboard works too: digits, ., + - * / and Backspace.
  function put(op) {
    if(!target || !target.value) return
    const text=target.value
    target.value=(operators.includes(text.at(-1))?text.slice(0,-1):text)+op; show(target)
  }
  function keydown(e) {
    const ops={'+':'+','-':'−','*':'×','/':'÷'}
    if(/^[0-9.]$/.test(e.key)) {e.preventDefault(); press([e.key])}
    else if(e.key==='Backspace') {e.preventDefault(); press(['back'])}
    else if(ops[e.key]) {e.preventDefault(); put(ops[e.key])}
  }
  return {
    // An amount field the keypad types into; `currency` gives its currency code.
    add(input,currency) {
      fields.set(input,currency)
      input.readOnly=true; input.inputMode='none'; input.autocomplete='off'
      input.addEventListener('focus',()=>setTarget(input))
      input.addEventListener('pointerdown',()=>setTarget(input))
      // A touch picks the field without focusing it, so iPhone neither scrolls to it nor shows a
      // focus ring; a name being typed lets go of the keyboard and the keypad comes back.
      input.addEventListener('touchstart',e=>{
        e.preventDefault(); setTarget(input)
        if(document.activeElement!==input) document.activeElement?.blur?.()
      },{passive:false})
      input.addEventListener('keydown',keydown)
      if(!target) setTarget(input)
    },
    forget() {fields.clear(); target=null},
    focus(input) {setTarget(input)},
    refresh() {for(const input of fields.keys()) show(input)},
    showRecord(on) {recordKey.hidden=!on},
    // Turns sums into their results, ready for the form to be read. Throws with a message on a bad sum.
    settle() {
      for(const [input,currency] of fields) {
        const text=input.value.trim()
        if(text && isSum(text)) {input.value=sumText(text,currency()); show(input)}
      }
    }
  }
}
