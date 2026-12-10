// Light or dark: Automatic follows the iPhone, Light and Dark choose one. A device preference,
// kept outside the ledger like haptics. It sets data-dark on the page, which switches on the dark
// version of themes that have one. index.html applies the same rule before the first paint.
const key='recorder-appearance', query=matchMedia('(prefers-color-scheme: dark)')
export const modes=['auto','light','dark']
export function appearance() {
  try {const mode=localStorage.getItem(key); return modes.includes(mode)?mode:'auto'} catch {return 'auto'}
}
export function applyAppearance() {
  const mode=appearance()
  document.documentElement.toggleAttribute('data-dark',mode==='dark' || (mode==='auto' && query.matches))
}
export function setAppearance(mode,changed) {
  try {localStorage.setItem(key,mode)} catch {}
  applyAppearance(); changed?.()
}
// The iPhone switching to dark or light matters only on Automatic.
export function followSystem(changed) {query.addEventListener('change',()=>{applyAppearance(); changed?.()})}
