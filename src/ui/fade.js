// Changes that dissolve instead of snapping: the old look goes out of focus as the new one comes
// into it. Used where one thing stands in for another in the same place (amounts and their dots,
// one chart and the next, a message). Drawing only: the page itself changes at once, so taps and
// VoiceOver never wait. With Reduce Motion on there is no blur or movement, only a short fade.
import {reduced} from './motion.js'

const MOVE='cubic-bezier(.32,.72,0,1)', FADE='cubic-bezier(.25,.1,.25,1)'
const quietly=node=>{node.setAttribute('aria-hidden','true'); node.inert=true; return node}
function comeIn(node,blur,delay=40) {
  if(reduced()) return node.animate({opacity:[0,1]},{duration:120})
  return node.animate({opacity:[.01,1],...(blur?{filter:['blur('+blur+'px)','blur(0px)']}:{})},{duration:260,delay,easing:FADE,fill:'backwards'})
}
function goOut(node,blur,from=1,duration=200) {
  if(reduced()) return node.animate({opacity:[from,0]},{duration:120,fill:'forwards'})
  return node.animate({opacity:[from,0],...(blur?{filter:['blur(0px)','blur('+blur+'px)']}:{})},{duration,easing:FADE,fill:'forwards'})
}
const slideFrom=(node,x,y,delay=0)=>{
  if(!reduced() && Math.hypot(x,y)>.5) node.animate({translate:[x+'px '+y+'px','0px 0px']},{duration:300,delay,easing:MOVE,fill:'backwards'})
}

// ---------- Text ----------
// Notes every piece of text on screen within `root` and returns a function to call after the
// change: text that differs dissolves into its new form, and what it pushes aside slides over.
// Only the part that differs is touched, so in "MYR 1,500.00" the figure changes and MYR stays sharp.
const ownText=el=>[...el.childNodes].find(n=>n.nodeType===3 && n.data.trim())
function textRect(node) {const range=document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect()}
function readText(root) {
  const found=new Map()
  const walk=(el,path)=>{
    if(el.tagName==='SELECT' || el.tagName==='svg') return
    const text=ownText(el)
    if(text) {
      const rect=textRect(text)
      if(rect.width && rect.bottom>0 && rect.top<innerHeight) found.set(path,{el,text,value:text.data,rect})
    }
    ;[...el.children].forEach((child,i)=>walk(child,path+'/'+i))
  }
  walk(root,'')
  return found
}
export function watchText(root) {
  const before=readText(root), tops=[...root.children].map(block=>block.getBoundingClientRect().top)
  return ()=>{
    // Read everything first, then write, so the page is laid out once.
    const after=readText(root), changed=[], moved=[]
    // A block below a card that changed height moves as one, with its text.
    const drops=[...root.children].map((block,i)=>block.getClientRects().length?tops[i]-block.getBoundingClientRect().top:0)
    for(const [path,now] of after) {
      const was=before.get(path)
      if(!was) continue
      was.rect.y-=drops[path.split('/')[1]] ?? 0
      if(was.value!==now.value) changed.push([was,now])
      else if(getComputedStyle(now.el).display!=='inline') moved.push([now.el,was.rect.left-now.rect.left,was.rect.top-now.rect.top])
    }
    // One at a time, so nothing crosses: a label waits for a long figure to go before it closes the
    // gap, and a figure waits for its label to make room.
    const closing=changed.some(([was,now])=>now.rect.width<was.rect.width)
    drops.forEach((drop,i)=>slideFrom(root.children[i],0,drop))
    for(const [el,x,y] of moved) slideFrom(el,x,y,closing?90:0)
    for(const [was,now] of changed) dissolve(was,now,closing)
  }
}
const part=(text,css)=>{const el=document.createElement('x-fade'); el.textContent=text; el.style.cssText=css; return el}
// How much of both texts matches at the start and the end, in whole words.
function common(a,b) {
  let start=0, end=0
  const most=Math.min(a.length,b.length)
  while(start<most && a[start]===b[start]) start++
  start=a.lastIndexOf(' ',start-1)+1
  while(end<most-start && a.at(-1-end)===b.at(-1-end)) end++
  const space=a.slice(a.length-end).indexOf(' ')
  return [start,space<0?0:end-space]
}
function dissolve(was,now,closing) {
  const size=parseFloat(getComputedStyle(now.el).fontSize), blur=Math.min(7,Math.max(3,size*.25))
  // Text on several lines can't be split without moving its line breaks.
  const oneLine=Math.max(was.rect.height,now.rect.height)<size*2, [start,end]=oneLine?common(was.value,now.value):[0,0]
  const flow='display:inline-block;'+(oneLine?'white-space:pre;':'')
  const cut=text=>[text.slice(0,start),text.slice(start,text.length-end),text.slice(text.length-end)]
  // An empty piece would still take up a line, and nudge the rest.
  const make=text=>cut(text).map(piece=>part(piece,piece?flow:'display:none'))
  const holder=part('','position:relative;'+flow), fresh=make(now.value), old=make(was.value)
  const ghost=quietly(part('','position:absolute;pointer-events:none;left:0;top:0;'+(oneLine?'white-space:pre;':'width:'+(was.rect.width+1)+'px;')))
  ghost.append(...old); old[0].style.visibility=old[2].style.visibility='hidden'
  holder.append(...fresh,ghost); now.text.replaceWith(holder)
  const at=holder.getBoundingClientRect()
  ghost.style.left=was.rect.left-at.left+'px'; ghost.style.top=was.rect.top-at.top+'px'
  for(const i of [0,2]) if(fresh[i].textContent) {
    const a=old[i].getBoundingClientRect(), b=fresh[i].getBoundingClientRect()
    slideFrom(fresh[i],a.left-b.left,a.top-b.top,closing?90:0)
  }
  goOut(old[1],blur,1,closing?160:200)
  // Plain text again once it settles.
  comeIn(fresh[1],blur,110).finished.then(()=>holder.replaceWith(now.text),()=>{})
}

// ---------- Views ----------
// Runs `change`, which puts different content in `stage`; the old content dissolves into the new,
// and what follows glides up or down to its new place instead of jumping.
export function swapView(stage,change) {
  const box=stage.getBoundingClientRect()
  if(!box.height || reduced()) {change(); if(box.height) comeIn(stage); return}
  // Tapping quickly: carry on from how it looks now.
  const showing=pieces(stage), from=showing.length?Number(getComputedStyle(showing[0]).opacity):1
  const ghost=quietly(document.createElement('div'))
  ghost.className='fade-ghost'
  ghost.style.height=Math.max(0,Math.min(box.height,innerHeight-box.top))+'px'
  for(const child of stage.children) if(!child.hidden && !child.classList.contains('fade-ghost')) ghost.append(child.cloneNode(true))
  for(const old of ghost.querySelectorAll('.fade-ghost')) old.remove()
  // A copied menu forgets its choice.
  const menus=[...stage.querySelectorAll('select')].filter(el=>!el.closest('[hidden],.fade-ghost'))
  ghost.querySelectorAll('select').forEach((copy,i)=>{if(menus[i]) copy.selectedIndex=menus[i].selectedIndex})
  for(const motion of stage.getAnimations()) motion.cancel()
  for(const piece of showing) for(const motion of piece.getAnimations()) motion.cancel()
  change()
  const height=stage.getBoundingClientRect().height
  stage.append(ghost)
  goOut(ghost,5,from).finished.then(()=>ghost.remove(),()=>ghost.remove())
  // Blur is costly on a large area, so tall blocks only fade.
  for(const piece of pieces(stage)) comeIn(piece,piece.offsetHeight<innerHeight*.6?5:0)
  if(Math.abs(height-box.height)<1) return
  stage.classList.add('fading')
  stage.animate({height:[box.height+'px',height+'px']},{duration:340,easing:MOVE}).finished.then(()=>{
    if(!stage.getAnimations().length) stage.classList.remove('fading')
  },()=>{})
}
// The blocks on screen: the view itself, or its parts when it is long.
function pieces(root) {
  const seen=[...root.children].filter(el=>{
    const r=el.getBoundingClientRect()
    return r.height && r.bottom>0 && r.top<innerHeight && !el.classList.contains('fade-ghost')
  })
  return seen.length===1 && seen[0].offsetHeight>innerHeight*.6 && seen[0].children.length>1?pieces(seen[0]):seen
}

// ---------- Messages ----------
// The status message rises softly into place and leaves the same way. The bubble only fades, as its
// frosted glass can't be blurred too; the words come into focus.
let leaving=0
export function showMessage(status,text,delay=0) {
  clearTimeout(leaving)
  // One message straight after another: the old bubble dissolves where it was.
  if(status.textContent && !reduced()) {
    const old=quietly(status.cloneNode(true)); old.removeAttribute('role'); status.after(old)
    goOut(old,0,Number(getComputedStyle(status).opacity)).finished.then(()=>old.remove(),()=>old.remove())
  }
  for(const motion of status.getAnimations()) motion.cancel()
  const words=document.createElement('span'); words.textContent=text
  status.replaceChildren(words)
  if(reduced()) status.animate({opacity:[0,1]},{duration:120,delay,fill:'backwards'})
  else {
    status.animate({opacity:[.01,1],translate:['0 10px','0 0']},{duration:320,delay,easing:MOVE,fill:'backwards'})
    comeIn(words,4,delay+40)
  }
  leaving=setTimeout(()=>{
    const words=status.firstElementChild
    if(!words) return
    if(!reduced()) goOut(words,4)
    status.animate(reduced()?{opacity:[1,0]}:{opacity:[1,0],translate:['0 0','0 6px']},{duration:reduced()?120:240,easing:FADE,fill:'forwards'}).finished
      .then(()=>{if(status.firstElementChild===words) clearMessage(status)},()=>{})
  },6500)
}
export function clearMessage(status) {
  clearTimeout(leaving); status.replaceChildren()
  for(const motion of status.getAnimations()) motion.cancel()
}
