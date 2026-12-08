// A light haptic tick on iPhone. Safari has no vibration API, but since iOS 18 a switch control
// (<input type="checkbox" switch>) plays a system tick when toggled, so a hidden one is toggled
// here. iOS only plays it while handling a tap (not a swipe), so call tick() synchronously in the
// tap's handler, before any await. Elsewhere this does nothing. The on/off choice is a preference of this device.
const key='recorder-haptics'
export const hapticsOn=()=>localStorage.getItem(key)!=='off'
export function setHaptics(on) {localStorage.setItem(key,on?'on':'off')}
export function tick() {
  if(!hapticsOn()) return
  // A fresh switch in <head> is never rendered, so it is unaffected by open modal sheets.
  const label=document.createElement('label'), input=document.createElement('input')
  input.type='checkbox'; input.setAttribute('switch','')
  label.setAttribute('aria-hidden','true'); label.style.display='none'
  label.append(input); document.head.append(label)
  label.click()
  label.remove()
}
