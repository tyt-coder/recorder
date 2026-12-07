import {amount,category,check,decimal,id,migrate,validate} from './model.js'
const header = ['date','name','category','currency','amount','note']
// Prefix spreadsheet formulas and escape literal leading apostrophes reversibly.
const dangerous = /^[\s]*[=+@-]|^[\t\r\n']/
const safe = s => dangerous.test(s) ? "'"+s : s
const unsafe = s => s.startsWith("'") && dangerous.test(s.slice(1)) ? s.slice(1) : s
export function csv(data) {
  const names = new Map(data.categories.map(c=>[c.id,c.name]))
  const rows = data.expenses.map(e=>[e.date,safe(e.name),safe(names.get(e.categoryId)),e.currency,decimal(e.amount,e.currency),safe(e.note)])
  return '\uFEFF'+[header,...rows].map(row=>row.map(s=>'"'+s.replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n'
}
function rows(input) {
  const result = [], text = input.replace(/^\uFEFF/,'')
  let row = [], cell = '', quoted = false, closed = false
  for (let i=0;i<text.length;i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (text[i+1] === '"') {cell += '"'; i++}
      else {quoted=false; closed=true}
    } else if (ch === ',' || ch === '\n' || ch === '\r') {
      row.push(cell); cell=''; closed=false
      if (ch !== ',') {
        if (ch === '\r' && text[i+1] === '\n') i++
        result.push(row); row=[]
      }
    } else {
      check(!closed && (ch !== '"' || !cell),'Malformed CSV field.')
      if (ch === '"') quoted=true
      else cell+=ch
    }
  }
  check(!quoted,'Unclosed CSV quote.')
  if (row.length || cell || closed) result.push([...row,cell])
  return result
}
export function importCSV(current,text) {
  const [labels,...records] = rows(text)
  check(JSON.stringify(labels) === JSON.stringify(header),'Expected CSV columns: '+header.join(', ')+'.')
  const next = structuredClone(current)
  for (const fields of records) {
    check(fields.length === 6,'Each CSV row needs six columns.')
    const [date,name,label,currency,value,note] = fields
    const cname = unsafe(label).trim()
    let c = next.categories.find(c=>c.name.toLowerCase() === cname.toLowerCase())
    if (!c) {c=category(cname); next.categories.push(c)}
    if (!next.settings.enabled.includes(currency)) next.settings.enabled.push(currency)
    next.expenses.push({version:5,accountId:null,paymentId:null,claim:null,time:'',id:id(),date,name:unsafe(name),categoryId:c.id,currency,amount:amount(value,currency),note:unsafe(note)})
  }
  return validate(next)
}
export const restore = text => migrate(JSON.parse(text))
