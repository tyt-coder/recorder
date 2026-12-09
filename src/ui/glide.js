// A highlight that slides between the buttons of a single-choice group (the bottom tabs, the
// Expense / Money in / Transfer switch, the Ledger type chips) instead of jumping.
// The selected button is the one with aria-pressed="true" or aria-current. The highlight copies that
// button's own background, corners, border and shadow, so every theme keeps its look; CSS then makes
// the buttons themselves transparent.
const selected=container=>container.querySelector(':scope > [aria-pressed=true], :scope > [aria-current]')
const observer=new ResizeObserver(entries=>{for(const entry of entries) settle(entry.target)})

function highlight(container) {
  let el=container.querySelector(':scope > .glider')
  if(!el) {
    el=document.createElement('span'); el.className='glider'; el.setAttribute('aria-hidden','true')
    container.prepend(el)
  }
  return el
}
// The selected button's look, read with the group's own styles switched off for a moment.
// Transitions are paused while reading, or a colour fade would be read at its transparent start.
function look(container,button) {
  container.classList.add('measuring'); container.classList.remove('glides')
  const s=getComputedStyle(button)
  const value={background:s.backgroundColor,radius:s.borderRadius,shadow:s.boxShadow,
    border:s.borderTopStyle==='none'?'0 solid transparent':s.borderTopWidth+' '+s.borderTopStyle+' '+s.borderTopColor}
  container.classList.add('glides'); container.classList.remove('measuring')
  return value
}
// Moves the highlight onto `button`, looking like the selected button.
function place(container,button,animate) {
  const el=highlight(container), chosen=selected(container)
  if(!button || !chosen || !button.offsetWidth) {el.hidden=!chosen; return false}
  const {background,radius,shadow,border}=look(container,chosen)
  el.hidden=false
  el.classList.toggle('instant',!animate)
  Object.assign(el.style,{background,borderRadius:radius,boxShadow:shadow,border,
    width:button.offsetWidth+'px',height:button.offsetHeight+'px',
    transform:'translate('+button.offsetLeft+'px,'+button.offsetTop+'px)'})
  if(!animate) {el.offsetWidth; el.classList.remove('instant')}
  return true
}
// Put the highlight back on the selected button at once, for example after a resize, or once a
// sheet opens and the group has a size. A pending slide (see glide) runs from here.
function settle(container) {
  const from=container.glideFrom
  if(from && container.contains(from) && place(container,from,false)) {
    container.glideFrom=null
    requestAnimationFrame(()=>place(container,selected(container),true))
  } else if(!from) place(container,selected(container),shown(container))
}
// Already on screen with a size: a move then slides rather than jumps.
const shown=container=>{const el=highlight(container); return !el.hidden && el.style.width!==''}
// Call after the selection changes. `from` is the button to slide from, when the group was rebuilt
// (or lives in another sheet) and the highlight has no earlier position of its own.
export function glide(container,from=null) {
  if(!container.glides) {
    container.glides=true
    if(getComputedStyle(container).position==='static') container.style.position='relative'
    observer.observe(container)
  }
  container.classList.add('glides')
  if(from) {container.glideFrom=from; settle(container); return}
  place(container,selected(container),shown(container))
}
