// Whether two records hold the same values, whatever order their fields were written in.
const ordered=value=>value && typeof value==='object' && !Array.isArray(value)
  ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])):value
export const sameRecord=(a,b)=>JSON.stringify(ordered(a))===JSON.stringify(ordered(b))
