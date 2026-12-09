// Expanding and collapsing, as on iOS: a section's height glides open or closed on the app's motion
// curve while its content fades, and the chevron turns at once. It covers every <details> in the
// app through one listener. A summary whose own click handler calls preventDefault (the Analytics
// rows) is left to that handler, which can call expandFrom or collapseFrom after it redraws.
const duration=340, fade=220, easing='cubic-bezier(.32,.72,0,1)'
const still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
const content=details=>[...details.children].filter(el=>el.tagName!=='SUMMARY')
// The height of the section when closed: its summary plus its own padding and border.
function closedHeight(details) {
  const s=getComputedStyle(details), summary=details.querySelector(':scope > summary')
  const box=parseFloat(s.paddingTop)+parseFloat(s.paddingBottom)+parseFloat(s.borderTopWidth)+parseFloat(s.borderBottomWidth)
  return (summary?.getBoundingClientRect().height ?? 0)+box
}
function stop(details) {
  details.motion?.cancel(); details.motion=null
  for(const el of content(details)) for(const a of el.getAnimations()) a.cancel()
}
function run(details,from,to,opening,done) {
  stop(details)
  details.style.overflow='hidden'
  const motion=details.animate({height:[from+'px',to+'px']},{duration,easing})
  for(const el of content(details)) el.animate({opacity:opening?[0,1]:[1,0]},{duration:fade,easing:'ease',fill:opening?'none':'forwards'})
  details.motion=motion
  motion.onfinish=()=>{
    stop(details); details.style.overflow=''
    done?.()
  }
  motion.oncancel=()=>{details.style.overflow=''}
}
// Opens `details` (already open or not) as if from `from` pixels tall, by default its closed height.
export function expandFrom(details,from=closedHeight(details)) {
  stop(details); details.classList.remove('closing')
  details.open=true
  if(still()) return
  run(details,from,details.getBoundingClientRect().height,true)
}
// Closes `details`, starting from `from` pixels tall, by default its current height.
export function collapseFrom(details,from=details.getBoundingClientRect().height) {
  if(still()) {details.open=false; return}
  details.open=true; details.classList.add('closing')
  run(details,from,closedHeight(details),false,()=>{details.classList.remove('closing'); details.open=false})
}
document.addEventListener('click',event=>{
  const summary=event.target.closest('summary'), details=summary?.parentElement
  if(event.defaultPrevented || !details || details.tagName!=='DETAILS' || summary!==details.querySelector(':scope > summary')) return
  // A click inside a control in the summary (a select, a button) is not a toggle.
  if(event.target.closest('button,select,input,textarea,a')) return
  event.preventDefault()
  const now=details.getBoundingClientRect().height
  if(details.open && !details.classList.contains('closing')) collapseFrom(details,now)
  else expandFrom(details,details.motion?now:undefined)
})
