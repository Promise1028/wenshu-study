'use strict'
window.WenLibrary=(()=>{
  const root=new URL('.',document.currentScript.src||location.href)
  const enc=new TextEncoder(), dec=new TextDecoder()
  const pptx='application/vnd.openxmlformats-officedocument.presentationml.presentation'
  const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
  function to64(data){
    let str=''
    for(let i=0;i<data.length;i+=16384)str+=String.fromCharCode(...data.subarray(i,i+16384))
    return btoa(str)
  }
  async function get(path,{signal,cache='no-store'}={}){
    const controller=new AbortController()
    const abort=()=>controller.abort()
    const timer=setTimeout(abort,45000)
    if(signal?.aborted)abort()
    signal?.addEventListener('abort',abort,{once:true})
    try{
      const r=await fetch(new URL(path,root),{signal:controller.signal,credentials:'omit',cache,redirect:'error'})
      if(!r.ok)throw Error()
      return new Uint8Array(await r.arrayBuffer())
    }catch{throw Error('无法加载最新资料，请检查网络后重试。')}
    finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
  }
  async function open(key,id,data){
    const body=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData:enc.encode(id)},key,data.subarray(12))
    return new Uint8Array(body)
  }
  async function readCatalog(key,data,automatic=false){
    const version=automatic?Math.floor(Date.now()/30000):Date.now()
    const raw=data||await get('catalog.bin?v='+version,{cache:automatic?'default':'no-store'})
    const c=JSON.parse(dec.decode(await open(key,'catalog',raw)))
    if(!Number.isSafeInteger(c.rev)||c.rev<1||!Array.isArray(c.files)||!c.hidden||
       c.files.some(f=>!/^[0-9a-f]{32}$/.test(f.id)||!Number.isInteger(f.chapter)||f.chapter<0||f.chapter>=8||
       !['image/jpeg','image/png','image/webp','application/pdf',pptx].includes(f.type)))throw Error('目录版本异常。')
    return c
  }
  function revisedCourse(base,listing){
    const changes=listing.changes||{}
    return {...base,chapters:base.chapters.map((ch,i)=>{
      const texts=changes[i+':pages'], tasks=changes[i+':questions']
      if(!texts&&!tasks)return ch
      const pages=texts?ch.pages.map(p=>Object.hasOwn(texts,p.number)
        ?{...p,text:texts[p.number],revised:true}:p):ch.pages
      const questions=tasks?tasks.map(q=>{
        const original=ch.questions.find(item=>item.number===q.number)
        return original?.text===q.text?q:{...q,revised:true}
      }):ch.questions
      return {...ch,pages,questions}
    })}
  }
  return {from64,to64,get,open,readCatalog,revisedCourse,pptx}
})()
