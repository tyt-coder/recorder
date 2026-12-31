// Dates as the app shows them, in the iPhone's own order and language: "Tue 22 Dec" for a day's
// heading and "22 Dec" in a row. The year appears only for years other than this one.
import {localDate} from './model.js'

const formats=new Map()
function show(date,weekday,today,locale) {
  const year=date.slice(0,4)!==today.slice(0,4), key=[weekday,year,locale].join()
  if(!formats.has(key)) formats.set(key,new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',timeZone:'UTC',...(weekday?{weekday:'short'}:{}),...(year?{year:'numeric'}:{})}))
  return formats.get(key).format(new Date(date+'T00:00:00Z'))
}
export const dayHeading=(date,today=localDate(),locale)=>show(date,true,today,locale)
export const dayShort=(date,today=localDate(),locale)=>show(date,false,today,locale)
