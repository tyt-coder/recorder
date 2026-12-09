// The Home Screen icon. iPhone copies the page's apple-touch-icon when the app is added to the
// Home Screen and never reads it again, so a choice here shows up the next time the app is added.
// Like haptics, it is a preference of this device and is not part of the backup.
const key='recorder-icon'
export const appIcons={
  Receipt:{small:'./icon-receipt-180.png',large:'./icon-receipt-512.png'},
  OG:{small:'./icon-180.png',large:'./icon-512.png'}
}
export const defaultIcon='Receipt'
export function currentIcon() {
  const name=localStorage.getItem(key)
  return Object.hasOwn(appIcons,name)?name:defaultIcon
}
export function applyIcon() {
  const icon=appIcons[currentIcon()]
  document.querySelector('link[rel=apple-touch-icon]').href=icon.small
  document.querySelector('link[rel=icon]').href=icon.large
}
export function setIcon(name) {
  if(!Object.hasOwn(appIcons,name)) return
  localStorage.setItem(key,name); applyIcon()
}
