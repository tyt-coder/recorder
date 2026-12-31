// Motion that follows Recorder Lab: pages and months ease in from the side they come from, sheets
// slide up and can be dragged down from anywhere and turn around smoothly when closed mid-slide, and
// the page title shrinks into the bar as the page scrolls. Drawing only, no data. With Reduce
// Motion on, movement becomes a short fade or nothing.
const motionQuery=matchMedia('(prefers-reduced-motion: reduce)')
export const reduced=()=>motionQuery.matches
const EASE='cubic-bezier(.2,.8,.2,1)'

// Runs a Web Animation; with Reduce Motion, only its opacity, quickly. Resolves when done.
export function play(node,frames,{duration=280,easing=EASE,delay=0}={}) {
  if(!node?.animate) return Promise.resolve()
  if(reduced()) {
    frames=frames.map(({transform,...rest})=>rest)
    if(!frames.some(f=>'opacity' in f)) return Promise.resolve()
    duration=Math.min(duration,120); delay=0
  }
  return node.animate(frames,{duration,easing,delay,fill:'backwards'}).finished.catch(()=>{})
}
// A block of content arriving; dir slides it in from the side it came from (1 from the right,
// -1 from the left, 0 rises a little). Hidden nodes are skipped.
export function enter(node,dir=0) {
  if(!node || !node.getClientRects().length) return Promise.resolve()
  return play(node,[{opacity:0,transform:dir?'translateX('+dir*18+'px)':'translateY(6px)'},{opacity:1,transform:'none'}],{duration:dir?300:260})
}
// A page arriving: each of its blocks eases in. Fixed children (the + button) stay put, since a
// moving parent would carry them along.
export function enterPage(page,dir=0) {
  for(const child of page.children) if(getComputedStyle(child).position!=='fixed') enter(child,dir)
}

// ---------- Sheets ----------
// Every <dialog class="sheet"> slides up over a fading backdrop and slides back down to close,
// whether closed by code, its × button, Escape, a tap above it, or a drag down. Closing one while it
// is still opening, or opening it while it closes, turns it around from where it is.
export function sheet(dialog) {
  const native={open:dialog.showModal.bind(dialog),close:dialog.close.bind(dialog)}
  let closing=null
  const settle=()=>{
    if(!closing) return
    clearTimeout(closing.timer); dialog.removeEventListener('transitionend',closing.end); closing=null
  }
  dialog.showModal=()=>{
    settle()
    const instant=dialog.classList.contains('switching')
    if(!dialog.open) {native.open(); for(const box of dialog.querySelectorAll('.sheet-body,.expense-fields')) box.scrollTop=0}
    dialog.classList.remove('dragging'); dialog.style.removeProperty('transform')
    if(instant) return dialog.classList.add('shown')
    dialog.getBoundingClientRect()
    requestAnimationFrame(()=>dialog.classList.add('shown'))
  }
  dialog.close=value=>{
    if(!dialog.open || closing) return
    dialog.classList.remove('shown','switching','dragging'); dialog.style.removeProperty('transform')
    const done=()=>{settle(); native.close(value)}
    closing={end:e=>{if(e.target===dialog && (e.propertyName==='transform' || e.propertyName==='opacity')) done()},timer:setTimeout(done,reduced()?160:520)}
    dialog.addEventListener('transitionend',closing.end)
  }
  // Switching between Expense, Money in and Transfer swaps sheets in place, with no slide.
  dialog.switchTo=(next,open)=>{next.classList.add('switching'); settle(); native.close(); open()}
  dialog.addEventListener('close',()=>{settle(); dialog.classList.remove('shown','switching','dragging'); dialog.style.removeProperty('transform')})
  dialog.addEventListener('cancel',event=>{event.preventDefault(); dialog.close()})
  dialog.addEventListener('click',event=>{if(event.target===dialog && event.clientY<dialog.getBoundingClientRect().top) dialog.close()})
  draggable(dialog)
}

// Dragging down moves the sheet with the finger: from its header at any time, or from anywhere in
// it while its content is scrolled to the top. Let go past a third of its height, or with a flick
// down, and it closes; otherwise it springs back.
function draggable(dialog) {
  const head=dialog.querySelector('.editor-head')
  let drag=null
  const scrolledInside=node=>{for(let n=node; n && n!==dialog; n=n.parentElement) if(n.scrollTop>0) return true; return false}
  const begin=(x,y,target,time)=>{drag={x,y,on:null,dy:0,grab:!!head?.contains(target),trail:[{y,time}]}}
  const move=(x,y,time,event)=>{
    if(!drag) return
    if(drag.on===null) {
      const dx=x-drag.x, dy=y-drag.y
      if(Math.abs(dx)<6 && Math.abs(dy)<6) return
      drag.on=dy>0 && Math.abs(dy)>Math.abs(dx) && (drag.grab || !scrolledInside(event.target))
      if(!drag.on) return
      drag.y=y; dialog.classList.add('dragging')
    }
    if(!drag.on) return
    event.preventDefault()
    drag.dy=Math.max(0,y-drag.y)
    dialog.style.transform='translateY('+drag.dy+'px)'
    drag.trail.push({y,time}); if(drag.trail.length>5) drag.trail.shift()
  }
  const end=()=>{
    if(!drag?.on) {drag=null; return}
    const a=drag.trail[0], b=drag.trail.at(-1), speed=(b.y-a.y)/Math.max(1,b.time-a.time)
    const away=drag.dy>dialog.offsetHeight/3 || (speed>0.5 && drag.dy>20)
    drag=null; dialog.classList.remove('dragging')
    if(away) dialog.close(); else dialog.style.removeProperty('transform')
  }
  dialog.addEventListener('touchstart',e=>{if(e.touches.length===1) begin(e.touches[0].clientX,e.touches[0].clientY,e.target,e.timeStamp); else drag=null},{passive:true})
  dialog.addEventListener('touchmove',e=>move(e.touches[0].clientX,e.touches[0].clientY,e.timeStamp,e),{passive:false})
  dialog.addEventListener('touchend',end); dialog.addEventListener('touchcancel',end)
  // A mouse drags by the header only, not by its buttons.
  if(!head) return
  head.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='mouse' || e.button!==0 || e.target.closest('button')) return
    head.setPointerCapture(e.pointerId); begin(e.clientX,e.clientY,head,e.timeStamp)
  })
  head.addEventListener('pointermove',e=>{if(e.pointerType==='mouse' && drag) move(e.clientX,e.clientY,e.timeStamp,e)})
  head.addEventListener('pointerup',e=>{if(e.pointerType==='mouse') end()})
  head.addEventListener('lostpointercapture',e=>{if(e.pointerType==='mouse' && drag) end()})
}

// ---------- Title ----------
// The page title shrinks into the bar as the page scrolls.
export function largeTitle(header) {
  let queued=false
  const update=()=>{queued=false; header.style.setProperty('--shrink',Math.min(1,Math.max(0,scrollY/56)).toFixed(3))}
  addEventListener('scroll',()=>{if(!queued) {queued=true; requestAnimationFrame(update)}},{passive:true})
  update()
  return update
}

// A floating button that slides out of the way while the page scrolls down, and back as it scrolls
// up or reaches either end. Returns a function that shows it at once, for when the page changes.
export function scrollAway(button) {
  let last=scrollY, turn=scrollY
  const away=on=>{button.classList.toggle('away',on); button.inert=on}
  addEventListener('scroll',()=>{
    const y=scrollY, end=document.documentElement.scrollHeight-innerHeight
    if((y>last)!==(last>turn)) turn=last
    last=y
    // Near the ends iPhone bounces, which isn't a change of direction.
    if(y<=8 || y>=end-8) {turn=y; away(false)}
    else if(Math.abs(y-turn)>12) away(y>turn)
  },{passive:true})
  return ()=>{last=turn=scrollY; away(false)}
}
