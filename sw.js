// Only the public sign-in document is handled here. The page itself stores
// authenticated, encrypted course objects. Never intercept management or API calls.
const home=self.registration.scope
const shell='wenshu-shell:'+home
async function remember(r){
  if(r.ok && !r.redirected && r.headers.get('Content-Type')?.includes('text/html')){
    const copy=r.clone()
    await (await caches.open(shell)).put(home,copy)
  }
}
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const response=await fetch(home,{cache:'force-cache'})
    if(!response.ok)throw Error('Study entry unavailable')
    await remember(response)
    await self.skipWaiting()
  })())
})
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
  const request=event.request
  if(request.method!=='GET'||request.mode!=='navigate')return
  const url=new URL(request.url)
  url.search=url.hash=''
  if(url.href!==home&&url.href!==home+'index.html')return
  event.respondWith((async()=>{
    let response
    try{
      response=await fetch(request)
      if(response.ok){
        event.waitUntil(remember(response).catch(()=>{}))
        return response
      }
      if(response.status<500 && response.status!==429)return response
    }catch{}
    return await (await caches.open(shell)).match(home)||response||Response.error()
  })())
})
