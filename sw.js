const prefix='recorder:'+self.registration.scope+':'
const cacheName=prefix+'v113'
const assets=['./','./index.html','./style.css','./manifest.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png','./scenes/fuji-day.svg','./scenes/fuji-night.svg','./scenes/sunset-day.svg','./scenes/sunset-night.svg','./scenes/seaside-day.svg','./scenes/seaside-night.svg','./themes/graphite-mint.css','./themes/native-ios-financial.css','./themes/sage-linen.css','./themes/paper-ledger.css','./themes/comic-pop.css','./themes/fuji.css','./themes/sunset.css','./themes/tangerine.css','./themes/clear.css','./themes/seaside.css','./src/ui/app.js','./src/ui/accounts.js','./src/lib/accounts.js','./src/ui/share.js','./src/ui/haptics.js','./src/ui/glide.js','./src/ui/motion.js','./src/ui/appearance.js','./src/ui/disclosure.js','./src/ui/releases.js','./src/lib/ledger.js','./src/lib/model.js','./src/lib/files.js','./src/lib/recurring.js','./src/lib/analytics.js','./src/lib/insights.js','./src/lib/rates.js','./src/ui/insights.js','./src/ui/recurring.js','./src/db.js']
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  // Refresh every file together so an older HTTP-cached module cannot enter the new release.
  await cache.addAll(assets.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})))
  await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(prefix) && key!==cacheName) await caches.delete(key)
  await self.clients.claim()
})()))
// The cache is opened once per worker start, not again for every file a cold start asks for.
let opened=null
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET' || !event.request.url.startsWith(self.registration.scope)) return
  event.respondWith((async()=>{
    const cache=await (opened ??= caches.open(cacheName))
    return await cache.match(event.request.mode==='navigate'?'./index.html':event.request) || fetch(event.request)
  })())
})