// A light haptic tick on iPhone. Safari has no vibration API, but since iOS 18 toggling a switch
// control (<input type="checkbox" switch>) plays a system tick, so a hidden one is toggled here.
// Elsewhere this does nothing. The on/off choice is a preference of this device, not ledger data.
const key='recorder-haptics'
const label=document.createElement('label'), input=document.createElement('input')
input.type='checkbox'; input.setAttribute('switch',''); input.tabIndex=-1
label.className='haptic-switch'; label.setAttribute('aria-hidden','true')
label.append(input)
export const hapticsOn=()=>localStorage.getItem(key)!=='off'
export function setHaptics(on) {localStorage.setItem(key,on?'on':'off')}
export function tick() {
  if(!hapticsOn()) return
  // Content outside an open modal sheet is inert, so the switch goes into the top open sheet.
  const parent=[...document.querySelectorAll('dialog[open]')].pop() ?? document.body
  if(label.parentNode!==parent) parent.append(label)
  label.click()
}
