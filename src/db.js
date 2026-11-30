import {initial,migrate,validate} from './lib/model.js'
const connection = new Promise((resolve,reject)=>{
  const req = indexedDB.open('recorder',1)
  req.onupgradeneeded = () => req.result.createObjectStore('ledger')
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})
// Read, modify and validate within one transaction, including across open tabs.
export async function update(change) {
  const db = await connection
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('ledger','readwrite'), store=tx.objectStore('ledger')
    const read=store.get('state')
    let next, failure
    read.onsuccess=()=>{
      try {
        const current=read.result === undefined ? initial() : migrate(read.result)
        next=validate(change(current) ?? current)
        store.put(next,'state')
      } catch(error) {failure=error; tx.abort()}
    }
    tx.oncomplete=()=>resolve(next)
    tx.onabort=()=>reject(failure ?? tx.error)
  })
}
