// Sums typed on the entry keypad, such as "12.50+8" or "45÷3", worked out exactly. Each number is a
// fraction of BigInts, so nothing passes through floating point; the result is rounded once, half away
// from zero, to the currency's minor unit (none for JPY, two for USD, three for KWD) and returned as a
// decimal string ready for amount(). × and ÷ bind tighter than + and −. A trailing operator is ignored,
// so "12+" reads as 12.
import {check,digits} from './model.js'

export const operators = ['+','−','×','÷']
const tokens = text => text.replace(/\s+/g,'').replace(/[*xX]/g,'×').replace(/\//g,'÷').replace(/-/g,'−').match(/\d*\.?\d+|\d+\.|[+−×÷]|./g) ?? []

function number(token) {
  check(/^(\d+\.?\d*|\.\d+)$/.test(token),'Enter numbers and + − × ÷ only.')
  const [whole,frac=''] = token.split('.')
  return {n:BigInt((whole || '0')+frac),d:10n**BigInt(frac.length)}
}
const apply = (a,op,b) => {
  if(op==='+') return {n:a.n*b.d+b.n*a.d,d:a.d*b.d}
  if(op==='−') return {n:a.n*b.d-b.n*a.d,d:a.d*b.d}
  if(op==='×') return {n:a.n*b.n,d:a.d*b.d}
  check(b.n!==0n,'Cannot divide by zero.')
  return {n:a.n*b.d,d:a.d*b.n}
}

// The exact value of a sum, as a fraction {n,d}.
export function evaluate(text) {
  const list = tokens(text)
  while(operators.includes(list.at(-1))) list.pop()
  check(list.length,'Enter an amount.')
  check(!operators.includes(list[0]),'Start with a number.')
  // Products and quotients first, then sums left to right.
  const terms = [number(list[0])], ops = []
  for(let i=1;i<list.length;i+=2) {
    const op = list[i], next = list[i+1]
    check(operators.includes(op) && next!==undefined && !operators.includes(next),'Enter numbers and + − × ÷ only.')
    const value = number(next)
    if(op==='×' || op==='÷') terms.push(apply(terms.pop(),op,value))
    else {ops.push(op); terms.push(value)}
  }
  let total = terms[0]
  ops.forEach((op,i) => {total = apply(total,op,terms[i+1])})
  return total
}

// The sum in minor units of `currency`, rounded half away from zero.
export function minorUnits(text,currency) {
  const {n,d} = evaluate(text), scale = 10n**BigInt(digits(currency))
  const sign = (n<0n) !== (d<0n) ? -1n : 1n, an = n<0n?-n:n, ad = d<0n?-d:d
  const q = (an*scale*2n+ad)/(2n*ad)
  return sign*q
}

// The sum as a plain decimal string in `currency`, such as "20.50", for amount() to check and store.
export function sumText(text,currency) {
  const units = minorUnits(text,currency)
  check(units>0n,'The amount must be more than zero.')
  check(units<=BigInt(Number.MAX_SAFE_INTEGER),'Amount is outside the supported range.')
  const p = digits(currency), s = String(units).padStart(p+1,'0')
  return p ? s.slice(0,-p)+'.'+s.slice(-p) : s
}

// True when the text is a sum to work out rather than a single number.
export const isSum = text => operators.some(op => text.replace(/^[+−]/,'').includes(op))
