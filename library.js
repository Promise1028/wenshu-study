'use strict'
window.WenLibrary=(()=>{
  const root=new URL('.',document.currentScript.src||location.href)
  const enc=new TextEncoder(), dec=new TextDecoder()
  const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
  function to64(data){
    let str=''
    for(let i=0;i<data.length;i+=16384)str+=String.fromCharCode(...data.subarray(i,i+16384))
    return btoa(str)
  }
  async function get(path){
    const controller=new AbortController()
    const timer=setTimeout(()=>controller.abort(),45000)
    try{
      const r=await fetch(new URL(path,root),{signal:controller.signal,credentials:'omit',cache:'no-store',redirect:'error'})
      if(!r.ok)throw Error()
      return new Uint8Array(await r.arrayBuffer())
    }catch{throw Error('无法加载最新资料，请检查网络后重试。')}
    finally{clearTimeout(timer)}
  }
  async function open(key,id,data){
    const body=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData:enc.encode(id)},key,data.subarray(12))
    return new Uint8Array(body)
  }
  async function readCatalog(key,data){
    const raw=data||await get('catalog.bin?v='+Date.now())
    const c=JSON.parse(dec.decode(await open(key,'catalog',raw)))
    if(!Number.isSafeInteger(c.rev)||c.rev<1||!Array.isArray(c.files)||!c.hidden||
       c.files.some(f=>!/^[0-9a-f]{32}$/.test(f.id)||!Number.isInteger(f.chapter)||
       !['image/jpeg','image/png','image/webp','application/pdf'].includes(f.type)))throw Error('目录版本异常。')
    return c
  }
  return {from64,to64,get,open,readCatalog}
})()
