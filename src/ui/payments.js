// The payment buttons in Add expense: one per payment type, in its colour, with the account it is
// paid from beneath. One tap picks both. `pick` gets the chosen id, or '' when the chosen button is
// tapped again (no payment type).
import {inkOn} from '../lib/model.js'

const make=(tag,text)=>{const el=document.createElement(tag); if(text!=null) el.textContent=text; return el}

export function paymentButtons(root,pick) {
  const chosen=()=>root.querySelector('[aria-pressed=true]')
  // Keeps the chosen button in sight by moving the row only, never the sheet around it.
  function reveal(smooth) {
    const button=chosen()
    if(!button || !root.clientWidth) return
    const edge=24, left=button.offsetLeft-edge, right=button.offsetLeft+button.offsetWidth+edge-root.clientWidth
    const to=root.scrollLeft>left?left:root.scrollLeft<right?right:null
    const still=matchMedia('(prefers-reduced-motion:reduce)').matches
    if(to!==null) root.scrollTo({left:to,behavior:smooth && !still?'smooth':'auto'})
  }
  // The row has a width only once the sheet is open.
  new ResizeObserver(()=>reveal(false)).observe(root)
  return {
    // `types` in the order to show; `accountName(id)` names the account each one is paid from by default.
    render(types,accountName) {
      root.hidden=!types.length
      root.replaceChildren(...types.map(type=>{
        const button=make('button'), text=make('span'), account=make('small'), name=accountName(type.id) ?? ''
        button.type='button'; button.dataset.payment=type.id; button.dataset.account=name
        button.style.setProperty('--payment',type.color); button.style.setProperty('--on-payment',inkOn(type.color))
        text.append(make('b',type.name),account); button.append(text)
        button.addEventListener('click',()=>{
          pick(button.getAttribute('aria-pressed')==='true'?'':type.id)
          reveal(true)
        })
        return button
      }))
    },
    // Marks the chosen type in place, so its colour fades in. The chosen one names the account
    // really used, which may have been changed by hand; the others name their default.
    choose(id,accountName) {
      for(const button of root.children) {
        const on=button.dataset.payment===id
        button.setAttribute('aria-pressed',String(on))
        button.querySelector('small').textContent=on?accountName:button.dataset.account
      }
    }
  }
}
