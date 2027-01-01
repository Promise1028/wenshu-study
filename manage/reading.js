;(()=>{
 const node=(tag,text,cls)=>{
   const e=document.createElement(tag)
   if(text)e.textContent=text
   if(cls)e.className=cls
   if(tag==='button')e.type='button'
   return e
 }
 // Fit the actual page between the controls, including after a rotation or a subject change.
 function viewport({root,box,stage,full,button,step,cancel,tap}){
   const controller=new AbortController()
   const on=(event,fn)=>box.addEventListener(event,fn,{signal:controller.signal,capture:true})
   let scale=1,start=null,skip=false,writing=false,ignore=0
   const fingers=new Map()
   const picture=()=>stage.querySelector('img')
   function fit(){
     const img=picture()
     if(!full()||!img?.naturalWidth||!box.clientHeight)return
     const ratio=img.naturalWidth/img.naturalHeight
     const width=Math.floor(Math.min(box.clientWidth,box.clientHeight*ratio)*scale)
     stage.style.width=width+'px'
     if(root.classList.contains('dr-reader'))stage.style.height=Math.floor(width/ratio)+'px'
     stage.style.setProperty('--flag-offset',Math.max(-23,Math.min(0,(width-box.clientWidth)/2))+'px')
   }
   const observer=new ResizeObserver(fit)
   observer.observe(box)
   function resize(multiplier,origin){
     scale=Math.max(1,Math.min(multiplier,4))
     box.classList.toggle('enlarged',scale>1)
     button.textContent=scale>1?'适应屏幕':'放大'
     fit()
     if(origin){
       const r=stage.getBoundingClientRect()
       box.scrollBy(r.left+r.width*origin.u-origin.x,r.top+r.height*origin.v-origin.y)
     }else box.scrollTo((box.scrollWidth-box.clientWidth)/2,(box.scrollHeight-box.clientHeight)/2)
   }
   const toggle=()=>resize(scale>1?1:box.clientWidth<620?2.25:1.65)
   button.onclick=toggle
   const distance=([a,b])=>Math.hypot(a.x-b.x,a.y-b.y)
   // Stop touch scrolling during a page gesture so the following tap still reaches the toolbar.
   box.addEventListener('touchmove',e=>{
     const first=fingers.values().next().value
     if(e.cancelable && first && (full()||writing||Math.abs(first.x-first.x0)>Math.abs(first.y-first.y0)))e.preventDefault()
   },{passive:false,signal:controller.signal})
   on('pointerdown',e=>{
     if(!picture()||e.target.closest('.answer-pin,.slide-message,.dr-state')||e.pointerType==='pen')return
     if(!fingers.size){
       skip=false
       writing=!!stage.querySelector('.ws-ink-pad.is-active')
     }
     const p={x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY}
     fingers.set(e.pointerId,p)
     if(fingers.size===2){
       cancel()
       e.stopPropagation()
       const pair=[...fingers.values()],r=stage.getBoundingClientRect()
       start={d:Math.max(distance(pair),1),scale,u:((pair[0].x+p.x)/2-r.left)/r.width,v:((pair[0].y+p.y)/2-r.top)/r.height}
     }else if(fingers.size>2)skip=true
     if(full()&&!writing&&e.pointerType!=='mouse')box.setPointerCapture?.(e.pointerId)
   })
   on('pointermove',e=>{
     const p=fingers.get(e.pointerId)
     if(!p||skip)return
     const dx=p.x-e.clientX,dy=p.y-e.clientY
     p.x=e.clientX;p.y=e.clientY
     if(start&&fingers.size===2){
       // Touch points arrive separately. Compare the pair once per frame so a fast
       // two-finger swipe cannot appear to pinch between the two pointer events.
       const pinch=start
       if(pinch.frame)return
       pinch.frame=requestAnimationFrame(()=>{
         pinch.frame=0
         if(start!==pinch||fingers.size!==2||skip||controller.signal.aborted)return
         const pair=[...fingers.values()],d=distance(pair)
         if(!pinch.zoom&&Math.abs(d-pinch.d)<11)return
         pinch.zoom=true
         if(full())resize(pinch.scale*d/pinch.d,{...pinch,x:(pair[0].x+pair[1].x)/2,y:(pair[0].y+pair[1].y)/2})
       })
     }else if(scale>1&&!writing&&fingers.size===1){
       box.scrollBy(dx,dy)
     }
   })
   on('pointercancel',()=>{start=null;fingers.clear();ignore=performance.now()+420})
   on('pointerup',e=>{
     const point=fingers.get(e.pointerId)
     if(!point)return
     point.x=e.clientX;point.y=e.clientY
     const all=[...fingers.values()]
     fingers.delete(e.pointerId)
     const x=point.x-point.x0,y=point.y-point.y0
     ignore=full()||skip||start||Math.hypot(x,y)>12?performance.now()+420:0
     if(!skip&&!start?.zoom){
       const swipe=all.length===(writing?2:1)&&all.every(p=>(p.x-p.x0)*Math.sign(x)>Math.max(42,Math.abs(p.y-p.y0)*1.45))
       if(swipe&&(scale===1||writing))step(x<0?1:-1)
       else if(full()&&!writing&&all.length===1&&Math.hypot(x,y)<9)tap()
     }
     if(fingers.size)skip=true
     else start=null
   })
   on('click',e=>{
     if((full()||skip||performance.now()<ignore)&&e.target.closest('.picture')){
       e.stopPropagation();e.preventDefault()
       if(full()&&!e.detail&&performance.now()>=ignore)tap()
     }
   })
   const reset=()=>{
     start=null;fingers.clear()
     if(full())resize(1)
     else{scale=1;button.textContent='放大';stage.style.width='';box.classList.remove('enlarged')}
   }
   return {fit,reset,toggle,destroy(){controller.abort();observer.disconnect()}}
 }
 function gallery({root,rows,current,load,go,title='课件目录'}){
   const modal=node('dialog','','ws-gallery'),head=node('div','','ws-gallery-head')
   const close=node('button','关闭'),grid=node('div','','ws-grid')
   close.onclick=()=>modal.close()
   head.append(node('strong',title),node('span',rows.length+' 页'),close)
   modal.append(head,grid)
   modal.setAttribute('aria-label',title)
   root.append(modal)
   const abort=new AbortController(),queue=new Set(),urls=[]
   let active=0
   async function fill(item){
     active++
     const n=Number(item.dataset.index)
     try{
       const source=await load(n,abort.signal)
       if(!source||abort.signal.aborted)return
       const img=new Image()
       img.alt='';img.decoding='async'
       if(typeof source==='string')img.src=source
       else{img.src=URL.createObjectURL(source);urls.push(img.src)}
       await img.decode()
       if(abort.signal.aborted)return
       const thumb=node('canvas')
       thumb.width=264;thumb.height=Math.round(264*img.naturalHeight/img.naturalWidth)
       thumb.getContext('2d').drawImage(img,0,0,thumb.width,thumb.height)
       item.firstChild.replaceChildren(thumb)
     }catch{if(!abort.signal.aborted)item.firstChild.textContent='点按查看原页'}
     finally{active--;pump()}
   }
   function pump(){
     while(active<2&&queue.size&&!abort.signal.aborted){
       const item=queue.values().next().value
       queue.delete(item);item.dataset.started='1';fill(item)
     }
   }
   const lazy=new IntersectionObserver(entries=>{
     for(const {target,isIntersecting} of entries){
       if(isIntersecting&&!target.dataset.started)queue.add(target)
       else queue.delete(target)
     }
     pump()
   },{root:grid})
   rows.forEach((r,i)=>{
     const item=node('button'),preview=node('div',r.text?.replace(/\s+/g,' ').slice(0,56)||'课件预览')
     item.append(preview,node('span',r.label))
     item.setAttribute('aria-label',r.label)
     if(i===current)item.setAttribute('aria-current','page')
     if(r.star)item.classList.add('bookmarked')
     item.dataset.index=i
     item.onclick=()=>{modal.close();go(i)}
     grid.append(item);lazy.observe(item)
   })
   if(!rows.length)grid.append(node('p','当前没有匹配的页面。'))
   modal.onclose=()=>{abort.abort();lazy.disconnect();for(const u of urls)URL.revokeObjectURL(u);modal.remove()}
   modal.showModal()
   const selected=grid.querySelector('[aria-current]')
   if(selected)grid.scrollTop=selected.offsetTop-grid.clientHeight/2
   close.focus({preventScroll:true})
 }
 function targets(links){
   if(links.length<=3)return links
   const pick=links.length>=10?[links.at(-3),links.at(-1)]:links.slice(0,2)
   const fold=node('details','','ws-fold'),label=node('summary','另 '+(links.length-2)+' 页')
   fold.append(label,...links.filter(l=>!pick.includes(l)))
   return [...pick,fold]
 }
 window.WSRead={viewport,gallery,targets,node}
})()
;
'use strict'
window.createReading=async function(course,key,pass,getListing,subject,firePath){
 const $=selector=>document.querySelector(selector), reader=$('#reader')
 let ci,chapter,index,selected='',returnTo
 const toast=message=>alert(message)
 function button(text,fn,cls=''){
   const b=el('button',text,cls)
   b.type='button'
   b.onclick=fn
   return b
 }
const el=(tag,text='',cls='')=>{
  const element=document.createElement(tag)
  element.textContent=text
  element.className=cls
  return element
}
function formatted(text,cls='prose'){return WenMath.block(text,cls)}
const utf8=new TextEncoder(),decode=new TextDecoder()
const bytes=s=>Uint8Array.from(atob(s),ch=>ch.charCodeAt(0))
function b64(input){
  let text=''
  const arr=new Uint8Array(input)
  for(let i=0;i<arr.length;i+=16384)text+=String.fromCharCode(...arr.subarray(i,i+16384))
  return btoa(text)
}
const salt=bytes('bXxqhdzuGnrLAK1nd8DU0A==')
async function asset(id,controller=new AbortController(),priority='auto'){
  const timer=setTimeout(()=>controller.abort(),25000)
  try{
    const response=await fetch('../'+(subject?firePath:'95ccc9493105/')+id+'.bin'+(id==='course'||id==='outline'?'?v=83838c40f5e2f884':''),{priority,signal:controller.signal,credentials:'omit',redirect:'error'})
    if(!response.ok)throw new Error('network')
    return new Uint8Array(await response.arrayBuffer())
  }finally{clearTimeout(timer)}
}
let courseKey,bookKey,bookId,pending=Promise.resolve()
const entries=new Map()
const storageKey=key=>key
const store={
  get:key=>entries.get(key)??null,
  put(key,raw){
    entries.set(key,raw)
    $('#save-state').textContent='正在保存…'
    pending=pending.then(async()=>{
      if(entries.get(key)!==raw)return
      try{
        localStorage.setItem(bookId+key,await seal(key,raw))
        if(!$('#volatile').hidden)return
        $('#save-state').textContent='已保存至本机'
      }catch{storageIssue()}
    })
  }
}
function storageIssue(){
  $('#volatile').hidden=false
  document.querySelector('.lesson')?.classList.add('save-failed')
  $('#save-state').textContent='暂存于本页'
}
async function derive(pass){
  const input=await crypto.subtle.importKey('raw',utf8.encode(pass),'PBKDF2',false,['deriveBits'])
  const data=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},input,256)
  return crypto.subtle.importKey('raw',data,'AES-GCM',false,['decrypt','encrypt'])
}
async function unlock(secret,key,encoded){
  const data=typeof encoded==='string'?bytes(encoded):encoded
  const result=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData:utf8.encode(key)},secret,data.subarray(12))
  return new Uint8Array(result)
}
async function seal(key,text){
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode(key)},bookKey,utf8.encode(text))
  return b64(iv)+b64(data)
}
async function restore(profile,code){
  bookKey=await derive(JSON.stringify(['manager-ink',profile,code]))
  bookId='ws.manager.'+b64(await crypto.subtle.digest('SHA-256',utf8.encode(b64(salt)+profile)))+':'
  try{
    for(let i=0;i<localStorage.length;i++){
      const name=localStorage.key(i)
      if(!name?.startsWith(bookId))continue
      const key=name.slice(bookId.length)
      try{entries.set(key,decode.decode(await unlock(bookKey,key,localStorage.getItem(name))))}
      catch{$('#save-state').textContent='部分旧记录未能读取'}
    }
    localStorage.setItem(bookId+'check','')
    localStorage.removeItem(bookId+'check')
  }catch{storageIssue()}
}
;(function(){
 const bindings=new WeakMap(), peers=new Set()
 const tools=[['browse','浏览','M7 11V6a1.5 1.5 0 0 1 3 0v5-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-12 5l-4-6a1.6 1.6 0 0 1 2-2l2 2v-3'],
  ['pen','笔','M4 16L16 4a3 3 0 0 1 4 4L8 20l-5 1 1-5M14 6l4 4'],
  ['highlight','荧光笔','M19 3l-9 9 4 4 8-8M10 12l-3 1-4 5h8l3-3M3 21h18'],
  ['erase','橡皮','M3 13l10-10a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L11 21H8l-5-5a2 2 0 0 1 0-3M7 9l9 9M11 21h10'],
  ['undo','撤销','M8 4l-5 5 5 5M3 9h11a6 6 0 0 1 0 12h-3'],
  ['clear','清空','M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7']]
 const colors=[['墨绿','#156653'],['朱红','#c73e36'],['蓝色','#3463be'],['金黄','#f5bd18']]
 const widths={pen:[1.2,2.3,4.6],highlight:[9,18,30],erase:[14,28,44]}
 // Recognize in screen pixels, then store ordinary normalized stroke points.
 function shape(points,{width:w,height:h}){
  if(points.length<6||!w||!h)return points
  const unit=n=>Math.max(0,Math.min(10000,Math.round(n*10000)))
  const p=points.map((v,i)=>v*(i%2?h:w)/10000)
  const dx=p.at(-2)-p[0],dy=p.at(-1)-p[1],span=Math.hypot(dx,dy)
  let minX=p[0],maxX=p[0],minY=p[1],maxY=p[1],length=0,bend=0
  for(let i=2;i<p.length;i+=2){
   const x=p[i],y=p[i+1]
   minX=Math.min(minX,x);maxX=Math.max(maxX,x)
   minY=Math.min(minY,y);maxY=Math.max(maxY,y)
   length+=Math.hypot(x-p[i-2],y-p[i-1])
   bend=Math.max(bend,Math.abs((x-p[0])*dy-(y-p[1])*dx))
  }
  if(span>=22 && length<1.25*span && bend/span<=Math.max(3,Math.min(12,span*.065))){
   const line=[points[0],points[1],points.at(-2),points.at(-1)]
   if(Math.abs(dy)<span*.045)line[1]=line[3]=Math.round((line[1]+line[3])/2)
   if(Math.abs(dx)<span*.045)line[0]=line[2]=Math.round((line[0]+line[2])/2)
   return line
  }
  const rx=(maxX-minX)/2,ry=(maxY-minY)/2,cx=minX+rx,cy=minY+ry
  const r=(rx+ry)/2
  if(p.length<16||r<10||span>r*.55||length<r*5||length>r*7.8||Math.min(rx,ry)<.72*Math.max(rx,ry))return points
  // Reject corners and strokes that double back instead of enclosing a center.
  let area=0,error=0
  for(let i=0;i<p.length;i+=2){
   const x=p[i]-cx,y=p[i+1]-cy,j=(i+2)%p.length
   const deviation=Math.abs(Math.hypot(x/rx,y/ry)-1)
   if(deviation>.31)return points
   error+=deviation*deviation
   area+=x*(p[j+1]-cy)-y*(p[j]-cx)
  }
  if(error>p.length*.008||Math.abs(area)<4.8*rx*ry)return points
  const radius=Math.min(r,cx,w-cx,cy,h-cy),circle=[]
  const steps=Math.max(24,Math.min(144,Math.ceil(Math.sqrt(radius)*12)))
  for(let i=0;i<=steps;i++){
   const angle=i*2*Math.PI/steps
   circle.push(unit((cx+radius*Math.cos(angle))/w),unit((cy+radius*Math.sin(angle))/h))
  }
  return circle
 }
 function valid(s){
  return s && Object.hasOwn(widths,s.tool) && Number.isInteger(s.color) && colors[s.color] &&
   s.width>0 && s.width<=1 && typeof s.width==='number' &&
   Array.isArray(s.points) && s.points.length>=2 && s.points.length%2===0 &&
   s.points.every(n=>Number.isInteger(n)&&n>=0&&n<=10000)
 }

 window.wenshuInk=function(mount,img,key){
  if(!mount || !img?.parentElement || typeof key!=='string' || !key.trim())return
  bindings.get(mount)?.()
  bindings.get(img)?.()
  const frame=img.parentElement
  let storageKey='wenshu.ink.v1:'+key
  const pad=document.createElement('canvas'), ctx=pad.getContext('2d')
  const cache=document.createElement('canvas'), base=cache.getContext('2d')
  const controller=new AbortController()
  const on=(el,event,fn)=>el.addEventListener(event,fn,{signal:controller.signal})
  let strokes=[], mode='browse', color=0, drawing=null, pointer=null, pending=0
  let ready=false, issue='', area=null
  const options={pen:0,highlight:3}
  const thickness={pen:1,highlight:1,erase:1}
  let snap=false
  frame.classList.add('ws-ink-frame')
  pad.className='ws-ink-pad'
  pad.setAttribute('aria-label','个人手写标注层')
  frame.append(pad)
  mount.classList.add('ws-ink')
  mount.innerHTML=`<div class="ws-ink-tools" role="group" aria-label="手写标注">
    ${tools.map(([id,name,path])=>`<button type="button" data-ink="${id}" title="${name}">
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>${name}</button>`).join('')}
   </div>
   <div class="ws-ink-foot">
    <div role="group" aria-label="标注颜色">${colors.map(([name],i)=>`<button type="button" data-ink-color="${i}" aria-label="${name}" title="${name}"></button>`).join('')}</div>
    <span role="status"></span>
   </div>
   <div class="ink-settings" role="group" aria-label="标注工具设置" hidden>
    <strong></strong>
    <div class="ink-weight" role="group" aria-label="笔迹粗细">
     ${['细','中','粗'].map((label,i)=>`<button type="button" data-width="${i}">${label}</button>`).join('')}
    </div>
    <button type="button" class="ink-shape" title="抬笔时自动规整直线和圆形" data-shape><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="7" cy="7" r="5"/><path d="M7 18 18 7"/></svg>一笔成型</button>
   </div>`
  const note=mount.querySelector('[role=status]')
  const settings=mount.querySelector('.ink-settings'),shapeButton=mount.querySelector('[data-shape]')
  const names={pen:'画笔',highlight:'荧光笔',erase:'橡皮'}
  let anchor=null
  function closeSettings(){
   if(!anchor)return
   settings.hidden=true
   anchor.setAttribute('aria-expanded','false')
   anchor=null
  }
  function toggleSettings(b){
   if(anchor)return closeSettings()
   anchor=b
   b.setAttribute('aria-expanded','true')
   settings.querySelector('strong').textContent=names[mode]+'粗细'
   shapeButton.hidden=mode==='erase'
   settings.hidden=false
   const box=mount.getBoundingClientRect(),r=b.getBoundingClientRect()
   const x=r.left+r.width/2-box.left
   const left=Math.max(0,Math.min(x-settings.offsetWidth/2,box.width-settings.offsetWidth-2))
   settings.style.left=left+'px'
   settings.style.setProperty('--tip',(x-left)+'px')
   const top=mount.closest('#dialog-body')?.getBoundingClientRect().top||0
   settings.classList.toggle('below',box.top-top<settings.offsetHeight+16)
  }
  on(document,'pointerdown',e=>{
   if(anchor&&!settings.contains(e.target)&&!anchor.contains(e.target))closeSettings()
  })
  on(document,'keydown',e=>{
   if(anchor&&e.key==='Escape'){
    e.preventDefault()
    anchor.focus({preventScroll:true})
    closeSettings()
   }
  })
  on(window,'resize',closeSettings)
  function toolbar(){
   pad.classList.toggle('is-active',ready && mode!=='browse')
   pad.classList.toggle('is-eraser',mode==='erase')
   for(const b of mount.querySelectorAll('[data-ink]')){
    const id=b.dataset.ink
    if(id==='undo'||id==='clear') b.disabled=!strokes.length || !!drawing
    else {
     b.disabled=!ready && id!=='browse'
     b.setAttribute('aria-pressed',String(mode===id))
     if(names[id]){
      b.setAttribute('aria-expanded',String(b===anchor))
      b.title=names[id]+(mode===id?' · 再点调节粗细':'')
     }
    }
   }
   for(const b of mount.querySelectorAll('[data-ink-color]')){
    b.disabled=!ready
    b.setAttribute('aria-pressed',String(Number(b.dataset.inkColor)===color && mode!=='erase'))
   }
   for(const b of mount.querySelectorAll('[data-width]')){
    b.disabled=!ready
    b.setAttribute('aria-pressed',String(+b.dataset.width===thickness[mode==='browse'?'pen':mode]))
   }
   shapeButton.disabled=!ready
   shapeButton.setAttribute('aria-pressed',String(snap))
   note.classList.toggle('ws-ink-error',!!issue)
   const hint=mode==='browse'?(window.studyCloud?.synced(storageKey)?'个人同步':'本机笔迹'):snap&&mode!=='erase'?'一笔成型':'再点调粗细'
   note.textContent=issue || (!ready?(img.complete?'图片不可用，暂时无法标注':'等待图片加载…'):
    hint+(!frame.closest('.slide-stage')?'':mode==='browse'?' · 左右滑翻页':' · 双指翻页'))
  }

  // Store ten-thousandths of the image size, independent of the surrounding margins.
  function draw(c,s){
   const {x,y,w,h}=area, p=s.points
   c.save()
   c.beginPath()
   c.rect(x,y,w,h)
   c.clip()
   c.globalCompositeOperation=s.tool==='erase'?'destination-out':'source-over'
   c.globalAlpha=s.tool==='highlight' ? .35 : 1
   c.strokeStyle=colors[s.color][1]
   c.lineCap=c.lineJoin='round'
   c.lineWidth=s.width*w
   c.beginPath()
   c.moveTo(x+w*p[0]/10000,y+h*p[1]/10000)
   for(let i=2;i<p.length;i+=2)c.lineTo(x+w*p[i]/10000,y+h*p[i+1]/10000)
   if(p.length===2)c.lineTo(x+w*p[0]/10000+.01,y+h*p[1]/10000)
   c.stroke()
   c.restore()
  }
  function paint(){
   pending=0
   if(!ready)return
   ctx.clearRect(0,0,pad.width,pad.height)
   ctx.drawImage(cache,0,0)
   if(drawing)draw(ctx,drawing)
  }
  function rebuild(){
   if(ready){
    base.clearRect(0,0,cache.width,cache.height)
    for(const stroke of strokes)draw(base,stroke)
    paint()
   }
   toolbar()
  }
  function fit(){
   const r=img.getBoundingClientRect(), box=pad.getBoundingClientRect()
   ready=!!(ctx && base && (img.tagName!=='IMG'||img.complete&&img.naturalWidth) && r.width && r.height && box.width && box.height)
   if(!ready){area=null;pad.width=0; toolbar(); return}
   const scale=Math.min(devicePixelRatio||1,2.5,((navigator.deviceMemory||4)<=2?1600:2304)/Math.max(box.width,box.height))
   if(area && pad.width===Math.round(box.width*scale) && pad.height===Math.round(box.height*scale) &&
      area.w===r.width*scale && area.h===r.height*scale &&
      area.x===(r.left-box.left)*scale && area.y===(r.top-box.top)*scale)return
   pad.width=cache.width=Math.round(box.width*scale)
   pad.height=cache.height=Math.round(box.height*scale)
   area={x:(r.left-box.left)*scale,y:(r.top-box.top)*scale,w:r.width*scale,h:r.height*scale}
   rebuild()
  }
  function read(){
   try{
    const raw=(store.get(storageKey))||'[]'
    const data=JSON.parse(raw)
    if(!Array.isArray(data) || !data.every(valid))throw Error()
    strokes=data;issue=''
   }catch{
    strokes=[]
    issue='本机标注读取失败，请检查浏览器存储权限'
   }
   rebuild()
  }
  function save(){
   try{
    const raw=JSON.stringify(strokes)
    store.put(storageKey,raw)
    issue=''
    for(const other of peers)if(other!==refresh)other(storageKey)
   }catch{
    issue='未能保存标注，请检查本机存储空间与权限'
   }
   rebuild()
  }
  function refresh(changed){
   if((changed===storageKey || changed===null) && !drawing)read()
  }
  on(window,'storage',e=>refresh(e.key))
  on(window,'wenshu-refresh',()=>refresh(null))
  peers.add(refresh)
  function confirmClear(){
   const dialog=document.createElement('dialog')
   dialog.className='ws-clear-dialog'
   dialog.setAttribute('aria-label','清空本页标注')
   dialog.innerHTML=`<strong>清空本页标注？</strong>
    <p>仅删除你在本页的笔迹。清空后无法撤销。</p>
    <div><button type="button" autofocus>取消</button><button type="button">确定</button></div>`
   dialog.querySelector('strong').prepend(mount.querySelector('[data-ink=clear] svg').cloneNode(true))
   const [cancel,confirm]=dialog.querySelectorAll('button')
   const original=strokes
   cancel.onclick=()=>dialog.close()
   confirm.onclick=()=>{
    dialog.close()
    if(strokes===original){strokes=[];save()}
   }
   dialog.onclose=()=>dialog.remove()
   mount.append(dialog)
   dialog.showModal()
  }
  on(mount,'click',e=>{
   const b=e.target.closest('[data-ink],[data-ink-color],[data-width],[data-shape]')
   if(!b || b.disabled || drawing)return
   const id=b.dataset.ink
   if(names[id]&&id===mode)return toggleSettings(b)
   if(!b.hasAttribute('data-shape'))closeSettings()
   if(id==='undo'){strokes.pop();save();return}
   if(id==='clear')return confirmClear()
   if(id)mode=id
   else if(b.hasAttribute('data-width')){
    thickness[mode]=Number(b.dataset.width)
   }else if(b.hasAttribute('data-shape')){
    snap=!snap
   }else {
    if(mode!=='highlight')mode='pen'
    options[mode]=Number(b.dataset.inkColor)
   }
   if(mode==='pen'||mode==='highlight')color=options[mode]
   toolbar()
  })

  function point(e){
   const r=img.getBoundingClientRect()
   if(!r.width || !r.height)return
   const unit=n=>Math.max(0,Math.min(10000,Math.round(n*10000)))
   const x=unit((e.clientX-r.left)/r.width), y=unit((e.clientY-r.top)/r.height)
   const p=drawing.points
   if(p.at(-2)!==x || p.at(-1)!==y)p.push(x,y)
  }
  const block=e=>{e.preventDefault();e.stopPropagation()}
  on(pad,'click',block)
  on(pad,'contextmenu',block)
  on(pad,'pointerdown',e=>{
   closeSettings()
   block(e)
   if(pointer!==null || !ready || mode==='browse' || e.button!==0)return
   const r=img.getBoundingClientRect()
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return
   pad.setPointerCapture(e.pointerId)
   pointer=e.pointerId
   drawing={tool:mode,color,width:Math.min(1,widths[mode][thickness[mode]]/r.width),points:[]}
   point(e)
   toolbar()
   paint()
  })
  on(pad,'pointermove',e=>{
   if(e.pointerId!==pointer)return
   block(e)
   for(const sample of e.getCoalescedEvents?.()||[])point(sample)
   point(e)
   if(!pending)pending=requestAnimationFrame(paint)
  })
  function finish(e){
   if(e.pointerId!==pointer)return
   if(e.type==='pointerup'){
    block(e)
    point(e)
    if(snap&&mode!=='erase')drawing.points=shape(drawing.points,img.getBoundingClientRect())
    strokes.push(drawing)
   }
   pointer=null; drawing=null
   if(e.type==='pointerup')save()
   else rebuild()
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])on(pad,event,finish)
  const size=new ResizeObserver(fit)
  size.observe(frame)
  size.observe(img)
  if(!img.complete){on(img,'load',fit);on(img,'error',fit)}
  on(window,'resize',fit)
  const removed=new MutationObserver(()=>{
   if(!img.isConnected || !mount.isConnected || !pad.isConnected || img.parentElement!==frame)destroy()
  })
  removed.observe(document.body,{childList:true,subtree:true})
  function destroy(){
   if(controller.signal.aborted)return
   mount.querySelector('dialog[open]')?.close()
   removed.disconnect()
   size.disconnect()
   controller.abort()
   cancelAnimationFrame(pending)
   peers.delete(refresh)
   bindings.delete(mount)
   bindings.delete(img)
   pad.width=cache.width=0
   pad.remove()
   frame.classList.remove('ws-ink-frame')
   mount.classList.remove('ws-ink')
   mount.replaceChildren()
  }
  bindings.set(mount,destroy)
  bindings.set(img,destroy)
  read()
  fit()
  function cancelStroke(){
   if(pointer===null)return
   if(pad.hasPointerCapture(pointer))pad.releasePointerCapture(pointer)
   pointer=null
   drawing=null
   rebuild()
  }
  function setPage(next,key){
   closeSettings()
   mount.querySelector('dialog[open]')?.close()
   // Change both image and stroke ownership before the next paint.
   if(pointer!==null && pad.hasPointerCapture(pointer))pad.releasePointerCapture(pointer)
   pointer=null
   drawing=null
   cancelAnimationFrame(pending)
   pending=0
   bindings.delete(img)
   size.unobserve(img)
   img.replaceWith(next)
   img=next
   bindings.set(img,destroy)
   size.observe(img)
   storageKey='wenshu.ink.v1:'+key
   read()
  }
  return {destroy,setPage,cancelStroke}
 }
})()
// Offsets refer to the original text. No slide text or answer is embedded here.
const slideEvidence={"0-13-1":[44,61,256],"0-14-1":[35,63,352],"0-15-1":[96,120,402],"0-16-1":[50,75,297],"0-17-1":[21,42,301],"0-18-1":[32,45,406],"0-19-2":[71,91,384],"0-20-2":[135,153,502],"0-11-2":[51,69,258],"0-22-3":[26,45,262],"0-23-4":[27,39,234],"0-24-4":[27,36,214],"0-25-4":[27,43,224],"0-26-4":[27,43,234],"0-27-4":[27,36,246],"0-28-4":[27,36,234],"0-29-4":[27,33,230],"0-30-4":[27,38,230],"0-31-4":[27,36,235],"1-5-1":[50,72,238],"1-9-1":[37,58,238],"1-12-2":[62,76,405],"1-13-2":[97,111,390],"1-14-2":[35,55,394],"1-14-3":[88,108,706],"1-11-3":[47,65,263],"1-5-3":[103,125,372],"1-9-3":[89,111,372],"1-15-4":[33,49,257],"1-16-5":[20,36,257],"1-17-6":[82,107,540],"1-18-6":[76,107,361],"1-19-6":[53,60,569],"1-20-6":[21,30,244],"1-28-7":[19,38,341],"1-29-7":[142,161,347],"1-30-7":[132,162,349],"1-26-7":[116,129,460],"1-27-7":[141,167,693],"1-48-8":[35,59,314],"1-50-8":[30,43,304],"1-49-8":[178,194,329],"1-34-9":[162,177,777],"1-35-9":[26,41,310],"1-66-10":[55,81,305],"1-67-10":[26,36,322],"1-68-10":[36,60,385],"2-5-1":[32,52,240],"2-6-1":[97,120,464],"2-24-2":[98,115,373],"2-25-2":[93,104,231],"2-27-2":[194,205,659],"2-30-2":[118,142,438],"2-31-2":[198,225,660],"2-34-3":[100,122,378],"2-35-3":[51,72,874],"2-36-4":[108,116,413],"2-37-4":[59,85,295],"2-38-4":[35,43,300],"2-39-4":[78,97,281],"2-40-4":[103,123,259],"2-47-5":[108,120,244],"2-48-5":[83,93,225],"2-54-6":[44,66,257],"2-55-6":[23,34,320],"2-56-6":[23,31,320],"2-57-6":[36,44,297],"2-59-7":[26,47,223],"2-60-7":[37,54,348],"2-63-8":[126,144,348],"2-64-8":[49,73,767],"2-65-8":[49,62,709],"2-76-9":[215,232,600],"2-77-9":[85,99,383],"2-86-10":[56,69,448],"2-88-10":[84,120,756],"3-10-1":[25,44,297],"3-17-2":[103,128,506],"3-18-2":[34,58,307],"3-30-3":[149,172,477],"3-31-3":[49,61,392],"3-32-3":[205,215,934],"3-33-3":[64,80,369],"3-34-3":[64,80,406],"3-35-3":[64,80,406],"3-36-3":[342,355,288],"3-39-4":[284,303,489],"3-40-4":[177,191,301],"3-45-4":[123,138,280],"3-46-4":[38,53,322],"3-48-5":[14,23,173],"3-45-5":[52,70,451],"3-46-5":[54,65,748],"3-73-6":[118,140,487],"3-74-6":[127,151,721],"3-75-6":[163,173,692],"3-61-7":[94,101,264],"3-62-7":[51,58,264],"3-63-7":[51,58,264],"3-64-7":[199,210,410],"3-65-7":[51,58,264],"3-66-7":[77,106,840],"3-67-7":[95,112,328],"3-68-7":[51,58,264],"3-69-7":[61,78,338],"3-70-7":[36,48,264],"3-71-7":[45,65,380],"3-25-8":[206,224,607],"3-26-8":[51,62,331],"3-27-8":[26,36,281],"3-37-9":[245,258,347],"3-38-9":[124,145,359],"3-49-10":[188,211,601],"3-50-10":[234,246,759],"3-75-11":[186,206,436],"3-76-11":[336,343,836],"4-3-1":[134,160,708],"4-4-2":[99,126,325],"4-5-2":[138,152,510],"4-6-2":[32,47,288],"4-7-2":[32,50,288],"4-8-3":[42,70,281],"4-9-3":[93,117,364],"4-10-3":[30,38,267],"4-11-3":[30,38,283],"4-12-3":[30,49,288],"4-13-3":[30,40,288],"4-14-3":[30,40,293],"4-16-4":[49,78,314],"4-17-4":[40,61,307],"4-18-4":[40,60,323],"4-19-5":[0,11,961],"4-20-5":[183,197,395],"4-21-5":[33,52,293],"4-22-6":[30,54,308],"4-23-6":[59,79,319],"4-24-6":[30,52,319],"4-25-6":[44,72,304],"4-26-6":[134,147,527],"4-27-6":[36,48,358],"4-28-7":[34,65,327],"4-20-7":[303,317,741],"4-47-8":[97,115,374],"4-48-8":[67,90,305],"4-49-8":[149,165,509],"4-64-9":[371,393,861],"4-65-9":[151,167,636],"4-55-9":[60,77,373],"4-47-9":[121,139,441],"4-61-9":[264,281,673],"4-62-9":[21,42,147],"4-63-9":[28,50,226],"4-49-9":[179,189,592],"4-50-9":[248,257,590],"4-54-9":[209,220,599],"5-3-1":[65,88,297],"5-4-1":[215,232,680],"5-5-2":[21,29,225],"5-6-2":[22,34,225],"5-7-2":[39,46,280],"5-8-2":[39,46,280],"5-9-2":[22,29,218],"5-10-3":[106,121,327],"5-11-3":[108,125,480],"5-12-3":[123,132,452],"5-59-4":[110,130,583],"5-60-4":[93,105,376],"5-65-5":[29,38,223],"5-64-5":[213,229,747],"5-66-5":[68,82,538],"5-67-5":[133,145,716],"5-69-5":[87,109,466],"6-9-1":[86,110,283],"6-10-1":[204,225,649],"6-11-1":[19,42,230],"6-12-1":[182,204,595],"6-13-1":[51,70,293],"6-19-2":[23,30,513],"6-18-2":[86,106,426],"6-16-2":[175,194,225],"6-17-2":[120,142,590],"6-22-2":[64,79,260],"6-23-2":[128,145,683],"6-24-2":[143,164,618],"6-41-3":[135,150,594],"6-37-3":[83,105,426],"6-35-3":[91,113,593],"6-36-3":[123,139,591],"6-39-3":[71,87,211],"6-40-3":[147,165,681],"6-42-3":[189,203,596],"7-3-1":[102,124,301],"7-5-1":[36,55,250],"7-7-2":[83,102,381],"7-8-2":null,"7-9-2":[194,205,591],"7-10-2":[245,272,311],"7-11-2":[113,122,543],"7-12-2":[48,57,673],"7-13-2":null,"7-14-2":[84,113,408],"7-15-2":null,"7-16-2":[28,52,254],"7-23-3":[35,60,291],"7-24-3":[35,55,275],"7-25-3":[46,64,269],"7-26-3":[35,62,291],"7-44-4":[69,94,306],"7-43-4":[84,110,377],"7-49-4":[153,178,279],"7-32-5":[189,202,426],"7-33-5":[145,165,616],"7-34-5":[159,184,569],"7-35-5":[340,374,897],"7-36-5":null,"7-37-5":[388,402,804]}
function readingMode({section,bar,ink,stage,original,step,cancel,onExit,menu,favorite}){
  const full=()=>section.classList.contains('is-full')
  const header=el('div','','reading-head'), links=el('div','','answer-links')
  const toggle=button('全屏阅读',()=>full()?exit():enter(),'read-toggle')
  const zoom=button('放大',null,'read-scale')
  const title=el('strong',chapter.title)
  header.append(title,links,menu,favorite,zoom,toggle)
  section.insertBefore(header,bar)
  const viewport=el('div','','slide-viewport'), pins=el('div','','slide-pins')
  stage.before(viewport)
  viewport.append(stage)
  stage.append(pins)
  const detail=el('dialog','','slide-answer')
  detail.onclose=()=>{if(!detail.open){detail.remove();section.classList.remove('ws-side')}}
  let wasNative=false, prior
  const controller=new AbortController()
  const on=(node,event,fn)=>node.addEventListener(event,fn,{capture:true,signal:controller.signal})
  const viewer=WSRead.viewport({root:section,box:viewport,stage,full,button:zoom,step,cancel,
    tap:()=>section.classList.toggle('ws-quiet')})
  const fit=viewer.fit
  function enter(){
    prior=document.activeElement
    section.classList.add('is-full')
    document.documentElement.classList.add('reading-full')
    toggle.textContent='退出全屏'
    toggle.focus({preventScroll:true})
    fit()
    // Keep the CSS viewport on browsers that deny native fullscreen (e.g. iPhone).
    if(section.requestFullscreen && document.fullscreenEnabled)
      section.requestFullscreen().catch(()=>{})
  }
  function exit(){
    if(!full())return
    detail.close()
    if(document.fullscreenElement===section)document.exitFullscreen().catch(()=>{})
    wasNative=false
    section.classList.remove('is-full')
    document.documentElement.classList.remove('reading-full')
    stage.style.width=''
    section.classList.remove('ws-quiet','ws-side')
    viewer.reset()
    toggle.textContent='全屏阅读'
    prior?.focus({preventScroll:true})
    onExit?.()
  }
  on(document,'fullscreenchange',()=>{
    if(document.fullscreenElement===section){
      wasNative=true
      if(!full())document.exitFullscreen().catch(()=>{})
    }else if(wasNative)exit()
  })
  on(document,'keydown',e=>{
    if(!full()||section.querySelector('dialog[open],.ink-settings:not([hidden])'))return
    if(e.key===' '&&!e.target.closest('input,button,textarea')){
      e.preventDefault();section.classList.toggle('ws-quiet');return
    }
    if(e.key==='Escape'){e.preventDefault();exit()}
    else if(!section.contains(e.target)&&['ArrowLeft','ArrowRight'].includes(e.key))step(e.key==='ArrowLeft'?-1:1)
  })
  function showAnswer(p,q,pos,label){
    const top=el('div','','answer-top')
    top.append(el('strong','第 '+p.number+' 页 · '+label),button('关闭',()=>detail.close()))
    const body=el('div','','answer-body')
    if(pos)body.append(el('small','本页要点或计算依据'),el('blockquote',p.text.slice(pos[0],pos[1])))
    else body.append(el('p','本页提供相关背景，作答请结合其他课件页。'))
    body.append(el('h3','作业第 '+q.number+' 题'),formatted(q.text),el('h3','参考答案'),formatted(q.answer))
    detail.replaceChildren(top,body)
    detail.setAttribute('aria-label',label)
    section.append(detail)
    if(full()&&innerWidth>=970&&innerHeight>=580){
      section.classList.add('ws-side')
      detail.show()
    }else detail.showModal()
  }
  function render(p){
    detail.close()
    links.replaceChildren()
    pins.replaceChildren()
    viewport.scrollTo(0,0)
    const matches=[]
    for(const q of chapter.questions){
      const key=ci+'-'+p.number+'-'+q.number
      const revised=subject||p.revised||q.revised
      if(revised?!q.pages.includes(p.number):!Object.hasOwn(slideEvidence,key))continue
      const pos=revised?null:slideEvidence[key],label='第 '+q.number+' 题'+(pos?'答案':'相关')
      const open=()=>showAnswer(p,q,pos,label)
      const link=button(label,open,pos?'evidence':'reference')
      link.setAttribute('aria-haspopup','dialog')
      links.append(link)
      if(!pos)continue
      matches.push({pos,label})
      if(pos[2]!=null){
        const pin=button(String(q.number),open,'answer-pin')
        pin.title=label
        pin.setAttribute('aria-label',label+'，查看依据')
        pin.style.top=pos[2]/10+'%'
        pins.append(pin)
      }
    }
    if(!matches.length)return
    original.replaceChildren()
    let end=0
    for(const {pos,label} of matches.sort((a,b)=>a.pos[0]-b.pos[0])){
      if(pos[0]<end)continue
      const mark=el('mark',p.text.slice(pos[0],pos[1]))
      mark.dataset.label=label
      original.append(p.text.slice(end,pos[0]),mark)
      end=pos[1]
    }
    original.append(p.text.slice(end))
  }
  return {enter,render,full,fit,zoom:viewer.toggle,destroy(){
    controller.abort()
    viewer.destroy()
    exit()
  }}
}

// Each lesson holds only the visible slide and a small window of decoded neighbours.
function readAhead(){
  const net=navigator.connection
  if(document.hidden||net?.saveData||['slow-2g','2g'].includes(net?.effectiveType))return 0
  if((navigator.deviceMemory||4)<=2||(net?.downlink>0&&net.downlink<1.2))return 1
  return net?.effectiveType==='3g'?2:3
}
function slideBuffer(pages){
  const cache=new Map()
  let ahead=1,lastPaint=0
  function drop(i){
    const entry=cache.get(i)
    if(!entry)return
    cache.delete(i)
    entry.controller.abort()
    if(entry.url)URL.revokeObjectURL(entry.url)
  }
  function get(i,preload=false){
    const id=pages[i]?.image
    if(!id)return Promise.resolve(null)
    if(cache.has(i))return cache.get(i).ready
    const entry={controller:new AbortController()}
    cache.set(i,entry)
    entry.ready=(async()=>{
      const encrypted=await asset(id,entry.controller,preload?'low':'high')
      const bytes=await unlock(courseKey,id,encrypted)
      if(entry.controller.signal.aborted)throw new DOMException('取消加载','AbortError')
      entry.url=URL.createObjectURL(new Blob([bytes],{type:'image/webp'}))
      const image=new Image()
      image.src=entry.url
      await image.decode()
      return image
    })().catch(error=>{
      if(cache.get(i)===entry)drop(i)
      throw error
    })
    return entry.ready
  }
  function trim(target,direction,visible){
    for(const i of cache.keys()){
      const distance=(i-target)*direction
      if(i!==visible&&(distance < -1||distance>ahead))drop(i)
    }
  }
  function fill(i,direction){
    // Start neighbours together. A slow page must not hold up the rest of the window.
    for(let n=1;n<=ahead;n++){
      const next=i+direction*n
      if(pages[next]&&!cache.has(next))get(next,true).catch(()=>{})
    }
  }
  function start(i,direction,visible){
    const limit=readAhead()
    const quick=visible>=0&&i===visible+direction&&performance.now()-lastPaint<1400
    ahead=Math.min(limit,quick?3:2)
    trim(i,direction,visible)
    const buffered=cache.has(i)
    const current=get(i)
    if(limit===3||buffered)fill(i,direction)
    return current
  }
  function warm(i,direction){
    lastPaint=performance.now()
    ahead=Math.min(ahead,readAhead())
    trim(i,direction,i)
    if(ahead<=2)fill(i,direction)
  }
  return {start,warm,clear(){for(const i of cache.keys())drop(i)}}
}
let leaveLesson
function lesson(onExit=null){
  const pages=chapter.pages, buffer=slideBuffer(pages)
  const section=el('article','','card lesson')
  if(returnTo && chapter.questions.some(q=>q.number===returnTo)){
    section.append(button('返回第 '+returnTo+' 题',()=>showQuestion(ci,returnTo),'ghost'))
  }
  const bar=el('form','','row pager')
  let target=index, shown=-1, serial=0, timer, inkLayer
  const prev=button('上一页',()=>turn(target-1)),next=button('下一页',()=>turn(target+1))
  const input=el('input')
  input.type='number'
  input.id='page-number'
  input.required=true
  input.setAttribute('aria-label','页码')
  bar.onsubmit=e=>{
    e.preventDefault()
    const n=pages.findIndex(item=>item.number===input.valueAsNumber)
    if(n<0){
      input.value=pages[index].number
      return toast('请输入有效的课件页码')
    }
    turn(n)
  }
  bar.append(prev,input,el('span','共 '+pages.length+' 页','small muted'),el('button','跳转'),next)
  const ink=el('div'), stage=el('div','','slide-stage')
  const note=el('div','','slide-message')
  note.setAttribute('role','status')
  const inkKey=()=>storageKey('slides:'+ci+':'+pages[index].number)
  const zoom=()=>focus.full()?focus.zoom():magnify(link.querySelector('img'),inkKey())
  const link=button('',zoom,'picture')
  link.setAttribute('aria-label','查看大图')
  const enlarge=button('放大原图',zoom,'ghost')
  const privacy=el('p','笔迹仅保存在本机，换设备前可导出记录。','small muted')
  const tools=el('div','','row'),original=el('p','','prose')
  const heading=el('strong','课件原文')
  const related=button('随课解析',()=>explain(null,pages[index],selection()),'soft')
  const aiPage=onExit?el('span'):mentor.action('AI 讲解',()=>mentor.explain(null,pages[index],selection()))
  aiPage.onpointerdown=e=>e.preventDefault()
  const hint=el('p','','small muted')
  original.id='original'
  tools.append(heading,related,aiPage)
  stage.append(link,note)
  section.append(bar,ink,stage)
  if(!onExit)section.append(enlarge,privacy,tools,hint,original)
  const markKey=n=>storageKey('ws:page:'+ci+':'+n)
  const starred=n=>store.get(markKey(n))==='true'
  const inked=n=>{const s=store.get('wenshu.ink.v1:'+storageKey('slides:'+ci+':'+n));return s&&s!=='[]'}
  const favorite=button('',()=>{
    store.put(markKey(pages[index].number),String(!starred(pages[index].number)))
    updateStar()
  },'ws-star')
  function updateStar(){
    const on=starred(pages[index].number)
    favorite.textContent=on?'★ 已收藏':'☆ 收藏'
    favorite.setAttribute('aria-pressed',String(on))
  }
  addEventListener('wenshu-refresh',updateStar)
  function gallery(){
    WSRead.gallery({root:section,rows:pages.map(p=>({
       label:'第 '+p.number+' 页'+(inked(p.number)?' · 有笔迹':''),text:p.text,star:starred(p.number)})),
       current:index,go:turn,load:async(i,signal)=>{
         const id=pages[i].image
         if(!id)return
         const bytes=onExit?await unlock(courseKey,id,await asset(id,{signal},'low')):await shelf.slide(id,{signal},'low')
         return new Blob([bytes],{type:'image/webp'})
       }})
  }
  const menu=button('缩略图',gallery,'ws-grid-open')
  const focus=readingMode({section,bar,ink,stage,original,menu,favorite,step:delta=>turn(target+delta),cancel:()=>inkLayer?.cancelStroke(),onExit})
  ink.hidden=link.hidden=enlarge.hidden=privacy.hidden=true
  reader.append(section)
  function showText(i){
    const p=pages[i]
    index=i
    input.value=p.number
    if(!onExit)$('#pick').hidden=true
    selected=''
    heading.hidden=related.hidden=original.hidden=!p.text
    heading.textContent=p.revised?'课件修订文字（原图不变）':'课件原文'
    original.textContent=p.text||''
    focus.render(p)
    updateStar()
    hint.textContent=p.text?'选中文字可以查找关联题目和课件。':'本页无提取文字，请查看原图。'
  }
  function controls(i){
    target=i
    prev.disabled=i===0
    next.disabled=i===pages.length-1
    input.value=pages[index].number
  }
  async function turn(i){
    if(i<0||i>=pages.length)return
    const direction=i<target?-1:1
    const request=++serial
    clearTimeout(timer)
    note.replaceChildren()
    controls(i)
    if(!onExit&&!focus.full()&&shown>=0&&reader.getBoundingClientRect().top<0)topOf(reader)
    if(i===shown){buffer.warm(i,direction);return}
    const p=pages[i]
    const waiting=()=>{note.textContent='正在加载第 '+p.number+' 页…'}
    if(shown<0)waiting()
    else timer=setTimeout(waiting,140)
    let image
    try{image=await buffer.start(i,direction,shown)}
    catch{
      if(request!==serial)return
      clearTimeout(timer)
      controls(index)
      note.replaceChildren('第 '+p.number+' 页加载失败',button('重试',()=>turn(i)))
      return
    }
    if(request!==serial||!section.isConnected)return
    clearTimeout(timer)
    note.replaceChildren()
    showText(i)
    shown=i
    stage.hidden=ink.hidden=link.hidden=enlarge.hidden=privacy.hidden=!image
    if(image){
      image.alt=chapter.title+' · 第 '+p.number+' 页'
      if(inkLayer)inkLayer.setPage(image,inkKey())
      else{
        link.replaceChildren(image)
        inkLayer=window.wenshuInk(ink,image,inkKey())
      }
    }else{
      inkLayer?.destroy()
      inkLayer=null
      link.replaceChildren()
    }
    if(store.get('slide-position:'+ci)!==String(p.number))store.put('slide-position:'+ci,String(p.number))
    buffer.warm(i,direction)
    focus.fit()
  }
  section.onkeydown=e=>{
    if(e.target.closest('dialog,input, textarea, [contenteditable]')||e.defaultPrevented)return
    if(e.key==='ArrowLeft')turn(target-1)
    if(e.key==='ArrowRight')turn(target+1)
  }
  leaveLesson=()=>{
    leaveLesson=null
    removeEventListener('wenshu-refresh',updateStar)
    focus.destroy()
    serial++
    clearTimeout(timer)
    inkLayer?.destroy()
    buffer.clear()
  }
  if(onExit)focus.enter()
  showText(index)
  turn(index)
}

 courseKey=key
 await restore(['','fire','chem'][subject],pass)
 pass=''
 return n=>{
   if(leaveLesson)return
   ci=n
   chapter=WenLibrary.revisedCourse(course,getListing()).chapters[n]
   index=Math.max(0,chapter.pages.findIndex(p=>String(p.number)===store.get('slide-position:'+n)))
   reader.hidden=false
   lesson(()=>{
     leaveLesson?.()
     reader.replaceChildren()
     reader.hidden=true
   })
 }
}

/* Local typesetting. Treat every source as plain text; retain the original notation for copying. */
;(()=>{
 const el=(tag,...parts)=>{
   const e=document.createElement(tag)
   e.append(...parts)
   return e
 }
 const span=(name,...parts)=>{
   const e=el('span',...parts)
   e.className='wm-'+name
   return e
 }
 const indices='₀₁₂₃₄₅₆₇₈₉ᵢₘₙⱼₖₐₑₓ₊₋'
 const digits='0123456789imnjkaex+−'
 const raised='⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'
 const fromIndex=s=>[...s].map(c=>digits[indices.indexOf(c)]||c).join('')
 const atom=/([A-Za-zΔα-ω]+)(?:_([A-Za-z0-9]|\{[A-Za-z0-9,+-]{1,14}\})|([₀-₉ᵢₘₙⱼₖₐₑₓ₊₋]+))?|[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+|\^(?:\([^()]{1,32}\)|\{[^{}]{1,32}\}|[A-Za-z0-9]+)|[Σ∫*+\-−×÷≈=<>≤≥]/g
 function symbols(s){
   const nodes=[]
   let pos=0
   for(const m of s.matchAll(atom)){
     if(m.index>pos)nodes.push(s.slice(pos,m.index))
     const [token,name,key,sub]=m
     if(name){
       const label=key?.replace(/[{}]/g,'')||(sub?fromIndex(sub):name==='Ed'?'d':'')
       const letter=el('var',name==='Ed'?'E':name)
       nodes.push(label?span('atom',letter,el('sub',label)):letter)
     }else if(token.startsWith('^')){
       const power=token.slice(1).replace(/^[(\{]|[)\}]$/g,'')
       nodes.push(el('sup',...symbols(power)))
     }else if(raised.includes(token[0])){
       nodes.push(el('sup',[...token].map(c=>'0123456789+−'[raised.indexOf(c)]).join('')))
     }else if(token==='*'&&/[pq]/.test(s[m.index-1]))nodes.push(el('sup','∗'))
     else if(token==='Σ'||token==='∫')nodes.push(span('big',token==='Σ'?'∑':token))
     else nodes.push(span('op',token==='-'?'−':token))
     pos=m.index+token.length
   }
   if(pos<s.length)nodes.push(s.slice(pos))
   return nodes
 }
 // Split only at the outer level. In particular, a sign in an exponent is never a line break.
 function split(s,signs){
   let level=0,start=0
   const parts=[]
   for(let i=0;i<s.length;i++){
     if('([{'.includes(s[i]))level++
     if(')]}'.includes(s[i]))level--
     if(!level&&signs.includes(s[i])&&s[i-1]!=='^'){
       parts.push(s.slice(start,i),s[i]);start=i+1
     }
   }
   parts.push(s.slice(start))
   return parts
 }
 const unbox=s=>s.startsWith('(')&&s.endsWith(')')&&!/\).+\(/.test(s)?s.slice(1,-1):s
 function fraction(top,bottom){
   return span('frac',span('num',...symbols(unbox(top))),span('den',...symbols(unbox(bottom))))
 }
 function term(s,bounds){
   if(s.startsWith('|')&&s.endsWith('|'))return span('abs',...formula(s.slice(1,-1),null))
   if(s.startsWith('∫')&&s.endsWith('dt')){
     const integral=span('integral',span('big','∫'))
     if(bounds)integral.append(span('upper',...symbols(bounds[2])),span('lower',...symbols(bounds[1])))
     const content=s.slice(1,-2).replace(/^\{|\}$/g,'')
     return span('integrand',integral,...formula(content,null),span('diff',...symbols('dt')))
   }
   const factors=split(s,'×')
   const part=t=>{
     const a=split(t,'/÷')
     if(a.length===3&&a[0]&&a[2])return fraction(a[0],a[2])
     if(/^\([^()/÷]+[/÷][^()/÷]+\)$/.test(t))return fraction(...t.slice(1,-1).split(/[/÷]/))
     return span('term',...symbols(t))
   }
   if(factors.length===3&&factors[0].startsWith('[')&&factors[2].endsWith('÷2'))
     return fraction(s.slice(0,-2),'2')
   return span('product',...factors.map((v,i)=>i%2?span('op',v):part(v)))
 }
 function formula(s,bounds){
   if(s.startsWith('|')&&s.endsWith('|')||s.startsWith('∫'))return [term(s,bounds)]
   const parts=split(s,'=≈<>≤≥')
   if(parts.length>1)return parts.flatMap((v,i)=>i%2?[el('wbr'),span('op',v)]:v?formula(v,bounds):[])
   const sums=split(s,'+−')
   return sums.map((v,i)=>i%2?span('op',v):term(v,bounds))
 }
 const candidate=/[A-Za-zΔΣα-ω₀-₉ᵢₘₙⱼₖₐₑₓ₊₋⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻0-9_(){}\[\]∫∞÷×+\-−－＋=＝<>＜＞≈≤≥|^*%./ \t]+/g
 const looksMath=/[₀-₉ᵢₘₙⱼₖₐₑₓ₊₋⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ΔΣα-ω∫∞÷×+−－＋=＝<>＜＞≈≤≥^]|[A-Za-z]_|[pq]\*|^([A-Za-z]|Ed|M[CLU]|TU|[A-Za-z]\([iS\d]+\))$|\w\s*\/\s*\w/
 function inline(line,bounds){
   const nodes=[]
   let pos=0
   for(const m of line.matchAll(candidate)){
     const raw=m[0].trim()
     if(!looksMath.test(raw)||raw.length>420||/https?:|www\.|[A-Za-z]{5}/.test(raw))continue
     const start=m.index+m[0].indexOf(raw)
     if(start>pos)nodes.push(line.slice(pos,start))
     const s=raw.replace(/[ \t]/g,'').replace(/[＝＋－＜＞]/g,c=>'=+−<>'['＝＋－＜＞'.indexOf(c)])
     const math=span('math',...formula(s,bounds))
     math.dataset.math=raw
     math.setAttribute('role','math')
     math.setAttribute('aria-label',raw)
     pos=start+raw.length
     if(/[，。、；？！）]/.test(line[pos]||''))nodes.push(span('punct',math,line[pos++]))
     else nodes.push(math)
   }
   if(pos<line.length)nodes.push(line.slice(pos))
   return nodes
 }
 const tableLine=s=>s&&(/\s[|｜]\s/.test(s)||/^\s*[|｜].+[|｜].+[|｜]\s*$/.test(s))
 const cells=s=>s.trim().replace(/^[|｜]|[|｜]$/g,'').split(/[|｜]/).map(t=>t.trim())
 function tableCell(value,tag){
   const pair=value.match(/^（([^，]+，)([^，]+)）$/)
   if(!pair)return el(tag,...inline(value))
   return el(tag,span('pair',span('pay','（',...inline(pair[1])),span('pay',...inline(pair[2]),'）')))
 }
 function wordsRatio(line){
   const m=line.match(/^([A-Z\u4e00-\u9fff]{1,14}(?:（[A-Z]）)?)\s*[=＝]\s*([（\u4e00-\u9fff][\u4e00-\u9fffA-Z（） ×]{1,60})\s*[÷/]\s*([（\u4e00-\u9fff][\u4e00-\u9fffA-Z（） ×]{1,60})([。，]|$)/)
   if(!m)return
   const factors=(s,cls)=>span(cls,...s.trim().replace(/^（(.+)）$/,'$1').split(/\s*×\s*/).map((t,i)=>span('factor',i?' × ':'',t)))
   const ratio=span('words',span('lhs',...inline(m[1]),' = '),span('frac',factors(m[2],'num'),factors(m[3],'den')))
   if(m[0].length>=30)ratio.classList.add('wm-long')
   ratio.dataset.math=m[0].slice(0,m[0].length-m[4].length)
   return [ratio,...inline(line.slice(ratio.dataset.math.length))]
 }
 function block(text,cls='prose',tag='div'){
   const box=el(tag)
   box.className=cls
   const lines=text.split('\n')
   const limits=text.match(/下限\s*([a-z][₀-₉])、上限\s*([a-z][₀-₉])/)
   for(let i=0;i<lines.length;){
     const line=lines[i++]
     if(/^教材第[\d、–]+页　/.test(line)){
       box.append(span('source',line))
       if(i<lines.length)box.append('\n')
       continue
     }
     if(tableLine(line)&&tableLine(lines[i])){
       const table=el('table'),head=table.createTHead(),body=table.createTBody()
       table.className='wm-table'
       const row=(parent,line,tag)=>parent.insertRow().append(...cells(line).map(t=>tableCell(t,tag)))
       row(head,line,'th')
       while(tableLine(lines[i])){
         if(!/^[\s:|｜-]+$/.test(lines[i]))row(body,lines[i],'td')
         i++
       }
       const wrap=el('div',table)
       wrap.className='wm-scroll'
       if(table.querySelector('.wm-pair'))wrap.classList.add('wm-matrix')
       box.append(wrap)
     }else{
       const ratio=wordsRatio(line)
       if(ratio){
         box.append(...ratio)
         if(i<lines.length)box.append('\n')
         continue
       }
       const nodes=inline(line,limits)
       const math=nodes.find(n=>n.dataset?.math||n.firstChild?.dataset?.math)
       const raw=math?.dataset.math||math?.firstChild?.dataset.math
       if(raw&&/[＝=]/.test(raw)&&(/^(?:计算公式|[①②](?:弧|点)弹性[^　]*)　/.test(line)||/^[A-Za-zΔΣ＝=(]/.test(line)&&line.length-raw.length<8)){
         box.append(span('display',...nodes))
       }else box.append(...nodes)
       if(i<lines.length)box.append('\n')
     }
   }
   return box
 }
 function plain(fragment){
   for(const m of fragment.querySelectorAll('[data-math]'))m.replaceWith(m.dataset.math)
   for(const tr of fragment.querySelectorAll('.wm-table tr'))tr.replaceWith([...tr.cells].map(c=>c.textContent).join(' ｜ ')+'\n')
   return fragment.textContent
 }
 function selection(range){
   const r=range.cloneRange()
   const parent=n=>(n.nodeType===1?n:n.parentElement)?.closest('[data-math]')
   const start=parent(r.startContainer),end=parent(r.endContainer)
   if(start)r.setStartBefore(start)
   if(end)r.setEndAfter(end)
   const fragment=r.cloneContents()
   return fragment.querySelector('[data-math]')?plain(fragment):null
 }
 document.addEventListener('copy',e=>{
   const s=window.getSelection()
   if(!e.clipboardData||s?.isCollapsed||!s?.rangeCount||document.activeElement?.matches('input,textarea'))return
   const text=selection(s.getRangeAt(0))
   if(text){e.clipboardData.setData('text/plain',text);e.preventDefault()}
 })
 window.WenMath={block,selection,plain}
})()
