'use strict'
window.Publisher=(()=>{
  const lib=window.WenLibrary, enc=new TextEncoder()
  const owner='Promise1028',repo='/repos/'+owner+'/wenshu-study'
  const stale='资料已在另一设备上更新，请先刷新目录，再重新操作。'
  if(window.top!==window.self){document.body.replaceChildren();throw Error('请直接打开管理网址')}
  function check(file,data){
    const magic=[...data.subarray(0,12)].map(v=>v.toString(16).padStart(2,'0')).join('')
    const ext=file.name.split('.').pop().toLowerCase()
    if(!file.name.trim()||file.name.length>160||/[/\\\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(file.name))throw Error('请使用简短、有效的文件名。')
    if(ext==='pdf'&&magic.startsWith('255044462d')&&new TextDecoder().decode(data.slice(-2048)).includes('%%EOF'))return 'application/pdf'
    if(['jpg','jpeg'].includes(ext)&&magic.startsWith('ffd8ff'))return 'image/jpeg'
    if(ext==='png'&&magic.startsWith('89504e470d0a1a0a'))return 'image/png'
    if(ext==='webp'&&magic.startsWith('52494646')&&magic.endsWith('57454250'))return 'image/webp'
    throw Error('文件内容与扩展名不符，请选择有效 PDF 或 JPG、PNG、WebP 图片。')
  }
  async function connect(code,token){
    if(!crypto.subtle)throw Error('请用系统浏览器打开 HTTPS 管理网址。')
    if(!code?.trim()||!token?.trim())throw Error('请输入课程口令和 GitHub 专用令牌。')
    const material=await crypto.subtle.importKey('raw',enc.encode(code.trim()),'PBKDF2',false,['deriveKey'])
    const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:lib.from64('bXxqhdzuGnrLAK1nd8DU0A=='),iterations:600000},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
    const base=await lib.get('95ccc9493105/course.bin?v=83838c40f5e2f884')
    const pack={"path":"9e18f2b66ab0/","names":"FBlb/nWW6HMsraIr/m4AWWCtqhfzw8SwlZO05puQ7a5XZZMkcE82kK3DTEPpJHZcW93f8YUcpYqtdsZ51lUD+Yy19FvKIuCv0FKWNm6QaGo=","new":{"id":"68ca0cf2b2dc0027bb179b398f520c9b","sha":"RSSGCNeWuhuBHKDKTcpgFCw4P8XhwVkhWYtn/Eq4TPs="},"brief":{"id":"8fa6115998532dd7135f49b3c192aaa8","sha":"nXR5gGWJzF6eBJNSsC4lUiXclHxnG04ZYyuh/D3eJck="},"chem":{"path":"be8d78c5d1eb/","new":{"id":"d902a9d51bef4146561197946371837a","sha":"7OR+6w1oIUaFnmld0PEI25JKCtLyHPOGjG8z87lSI3o="},"brief":{"id":"77b19846fa010eec15a30ec6c8c4b146","sha":"XoFRsmCEkfGsNjq9VruwLu6hXkhjgRPl5Udibe5vtXE="}}}, books=[{},{},{}], readers=[], scopes=['safety','fire','chem']
    let course,chapters,root,active=0,names
    const read=async (id,bytes)=>JSON.parse(new TextDecoder().decode(await lib.open(key,id,bytes)))
    try{
      books[0]=await read('course',base)
      names=await read('subject-names',lib.from64(pack.names))
    }catch{throw Error('课程口令错误，请核对。')}
    async function api(path,method='GET',data){
      const controller=new AbortController()
      const timer=setTimeout(()=>controller.abort(),method==='GET'?30000:180000)
      try{
        const res=await fetch('https://api.github.com'+path,{method,credentials:'omit',cache:'no-store',redirect:'error',
          headers:{Authorization:'Bearer '+token.trim(),Accept:'application/vnd.github+json',...(data?{'Content-Type':'application/json'}:{})},
          body:data?JSON.stringify(data):undefined,signal:controller.signal})
        if([401,403,404].includes(res.status))throw Error('请核对专用令牌的有效期、仓库选择及 Contents 读写权限，或稍后再试。')
        if(res.status===409||res.status===422)throw Error(stale)
        if(!res.ok)throw Error('GitHub 未能完成操作，请刷新目录后再试。')
        return await res.json()
      }catch(err){
        if(err instanceof TypeError||err instanceof DOMException||err instanceof SyntaxError)throw Error('无法确认 GitHub 响应，请检查网络并刷新目录，避免重复提交。')
        throw err
      }finally{clearTimeout(timer)}
    }
    const user=await api('/user')
    if(user.login?.toLowerCase()!==owner.toLowerCase())throw Error('此账户没有管理员权限。')
    const info=await api(repo)
    if(!info.permissions?.push||info.full_name.toLowerCase()!=='promise1028/wenshu-study')throw Error('此账户不能管理本课程。')
    let head,tree
    async function refresh(){
      const commit=await api(repo+'/commits/main')
      const listing=await api(repo+'/git/trees/'+commit.commit.tree.sha)
      const entry=listing.tree.find(f=>f.path==='catalog.bin'&&f.type==='blob')
      if(!entry)throw Error('仓库缺少资料目录，请检查发布状态。')
      const record=await api(repo+'/git/blobs/'+entry.sha)
      let catalog
      try{
        const raw=lib.from64(record.content)
        if(raw.length!==record.size||record.sha!==entry.sha)throw Error()
        catalog=await lib.readCatalog(key,raw)
      }catch{throw Error('加密资料目录不完整或无法解锁，请稍后刷新。')}
      head=commit.sha
      tree=commit.commit.tree.sha
      root=catalog
      return setListing()
    }
    function setListing(){
      const listing=active?{files:[],hidden:{},...root[scopes[active]],rev:root.rev}:root
      session.catalog=listing
      chapters=session.chapters=course.chapters.map((c,i)=>({title:c.title,pages:c.pages.length,
        practice:active===2?c.pages.reduce((n,p)=>n+(p.exercises?.length||0),0):0,
        questions:(listing.changes?.[i+':questions']||c.questions).length}))
      return listing
    }
    async function select(which){
      if(which&&!books[which].chapters){
        const dataPack=which===2?pack.chem:pack
        const id=dataPack.new.id
        const data=await read(id,await lib.get(dataPack.path+id+'.bin'))
        if(data.name!==names[which]||!data.chapters?.length)throw Error('课程数据与目录不符。')
        Object.assign(books[which],data)
      }
      active=session.active=which
      course=books[which]
      session.openSlides=readers[which]
      if(root)return setListing()
    }
    async function blob(id,bytes){
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(id)},key,bytes)
      const raw=new Uint8Array(iv.length+cipher.byteLength)
      raw.set(iv)
      raw.set(new Uint8Array(cipher),iv.length)
      const result=await api(repo+'/git/blobs','POST',{content:lib.to64(raw),encoding:'base64'})
      return result.sha
    }
    async function publish(change,progress=()=>{}){
      const baseHead=head,baseTree=tree
      const full=JSON.parse(JSON.stringify(root)), c=active?(full[scopes[active]]??={files:[],hidden:{}}):full
      const changes=[]
      const set=(path,sha)=>changes.push({path,mode:'100644',type:'blob',sha})
      const {chapter,kind,file,id}=change
      if(change.action!=='remove'&&(!Number.isInteger(chapter)||!chapters[chapter]))throw Error('请重新选择章节。')
      progress('正在检查最新版本…')
      const ref=await api(repo+'/git/ref/heads/main')
      if(ref.object.sha!==baseHead)throw Error(stale)
      if(change.action==='add'){
        if(!file?.size||file.size>24*1024*1024)throw Error('请选择非空文件，最大 24 MB。')
        const data=new Uint8Array(await file.arrayBuffer())
        const type=check(file,data)
        const uid=crypto.randomUUID().replaceAll('-','')
        progress('正在加密并上传文件…')
        set('extras/'+uid+'.bin',await blob('extra/'+uid,data))
        c.files.push({id:uid,chapter,name:file.name,size:file.size,type})
      }else if(change.action==='remove'){
        const idx=c.files.findIndex(f=>f.id===id)
        if(idx<0)throw Error(stale)
        const studyText=c.files[idx].studyText
        if(studyText&&/^[a-f0-9]{32}$/.test(studyText))set('extras/'+studyText+'.bin',null)
        c.files.splice(idx,1)
        set('extras/'+id+'.bin',null)
      }else if(change.action==='visibility'&&['pages','questions'].includes(kind)&&typeof change.hidden==='boolean'){
        const prop=chapter+':'+kind
        if(change.hidden)c.hidden[prop]=true
        else delete c.hidden[prop]
      }else throw Error('无法识别所选操作。')
      full.rev++
      progress('正在提交加密目录…')
      set('catalog.bin',await blob('catalog',enc.encode(JSON.stringify(full))))
      const next=await api(repo+'/git/trees','POST',{base_tree:baseTree,tree:changes})
      const commit=await api(repo+'/git/commits','POST',{message:'Update encrypted study materials',tree:next.sha,parents:[baseHead]})
      await api(repo+'/git/refs/heads/main','PATCH',{sha:commit.sha,force:false})
      head=commit.sha
      tree=next.sha
      root=full
      return setListing()
    }
    const session={names,select,refresh,publish,isLive:async()=> (await lib.readCatalog(key)).rev>=root.rev}
    await select(0)
    await refresh()
    if(window.createReading){
      for(const [i,book] of books.entries())readers[i]=await window.createReading(book,key,code.trim(),()=>session.catalog,i,i===2?pack.chem.path:pack.path)
      session.openSlides=readers[0]
    }
    code=''
    return session
  }
  return {connect}
})()
