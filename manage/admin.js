'use strict'

;(() => {
  const $ = selector => document.querySelector(selector)
  const chapter = $('#chapter')
  const book = $('#book')
  const slot = n=>book.value+':'+n
  function options(){
    chapter.replaceChildren(...session.chapters.map((c,i)=>new Option(c.title,i)))
    $('#file-error').textContent = ''
  }
  book.onchange = async()=>{
    if(busy)return
    busy = true
    const picker = $('#manage')
    picker.inert = true
    $('#progress').textContent = '正在读取课程…'
    try{
      catalog = await session.select(Number(book.value))
      $('#publish-error').textContent=''
      options()
      render()
    }catch(e){
      book.value=String(session.active)
      $('#publish-error').textContent=e.message||'课程未能载入，请稍后重试。'
    }finally{
      busy = picker.inert = false
      $('#progress').textContent = ''
    }
  }
  const drafts = new Map()
  const kinds = {pages:'课件', questions:'作业'}
  const types = { 'application/pdf':'PDF', 'image/jpeg':'JPG', 'image/png':'PNG', 'image/webp':'WebP' }
  let session, catalog, busy = false, timer, check = 0

  function formatSize(n) {
    return n >= 1048576 ? (n/1048576).toFixed(1)+' MiB' : Math.ceil(n/1024)+' KiB'
  }

  function node(tag, value, cls = '') {
    const el = document.createElement(tag)
    el.textContent = value
    el.className = cls
    return el
  }

  function clearCredentials() {
    $('#code').value = $('#token').value = ''
  }

  function reset() {
    clearCredentials()
    clearTimeout(timer)
    check++
    session = catalog = null
    drafts.clear()
    $('#file').value = ''
    $('#manage').hidden = $('#logout').hidden = true
  }
  $('#read-slides').onclick = () => {
    if (!session.openSlides) return alert('阅读器未载入，请检查网络并刷新页面。')
    session.openSlides(chapter.selectedIndex)
  }
  $('#logout').onclick = () => { reset(); location.reload() }
  window.addEventListener('pagehide', reset)
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload() })

  $('#login').onsubmit = async e => {
    e.preventDefault()
    if (busy) return
    $('#error').textContent = ''
    if (!window.Publisher?.connect) {
      $('#error').textContent = '管理组件未载入，请检查网络后刷新。'
      return
    }
    if (!$('#code').value.trim() || !$('#token').value.trim()) {
      $('#error').textContent = '请输入原课程口令和 GitHub 专用令牌。'
      return
    }
    busy = $('#enter').disabled = true
    $('#code').readOnly = $('#token').readOnly = true
    $('#enter').textContent = '正在验证…'
    try {
      session = await window.Publisher.connect($('#code').value.trim(), $('#token').value.trim())
      clearCredentials()
      catalog = session.catalog
      book.replaceChildren(...session.names.map((name,i)=>new Option(name,i)))
      options()
      $('#login').hidden = true
      $('#manage').hidden = $('#logout').hidden = false
      render()
      verify()
      chapter.focus({preventScroll:true})
      window.scrollTo(0,0)
    } catch (error) {
      $('#error').textContent = error.message || '无法连接，请核对口令、令牌和网络。'
    } finally {
      busy = $('#enter').disabled = false
      $('#code').readOnly = $('#token').readOnly = false
      $('#enter').textContent = '进入管理'
    }
  }

  function verify() {
    const current = ++check
    clearTimeout(timer)
    const state = $('#publish-state')
    const hint = $('#live-hint')
    const version = '版本 '+catalog.rev
    state.classList.remove('live')
    state.textContent = version+' · 已提交'
    hint.textContent = '正在核对学习页版本…'
    async function poll(left) {
      try {
        const live = await session.isLive()
        if (current !== check) return
        if (live) {
          state.textContent = version+' · 已上线'
          state.classList.add('live')
          hint.textContent = '学习页已更新。'
          return
        }
        hint.textContent = left ? '学习页尚未更新，将自动复查。' : '尚未确认上线，可稍后刷新状态。'
        if (left) timer = setTimeout(()=>poll(left-1),15000)
      } catch {
        if (current === check) hint.textContent = '暂时无法确认上线，请稍后刷新状态。'
      }
    }
    poll(12)
  }

  function renderDraft() {
    const file = drafts.get(slot(chapter.selectedIndex))
    $('#draft').hidden = !file
    $('#filename').textContent = file ? file.name+' · '+formatSize(file.size) : ''
    $('#pick-label').textContent = file ? '重新选择' : '选择文件'
    $('#upload').disabled = busy || !file || !!$('#file-error').textContent
  }

  function render() {
    const index = chapter.selectedIndex
    const current = session.chapters[index]
    $('#summary').textContent = session.chapters.length+' 章 · '+catalog.files.length+' 份补充资料'
    for (const kind of Object.keys(kinds)) {
      const hidden = !!catalog.hidden[index+':'+kind]
      const count = current[kind]
      const state = $('#'+kind+'-state')
      const button = $('[data-kind='+kind+']')
      if(kind==='questions'){
        state.previousElementSibling.textContent=current.practice?'课件自测题':'作业'
        if(current.practice){
          state.textContent=current.practice+' 题 · '+(catalog.hidden[index+':pages']?'随课件下架':'随课件共享')
          state.classList.toggle('off',!!catalog.hidden[index+':pages'])
          button.hidden=true
          continue
        }
      }
      state.textContent = count ? count+(kind==='pages'?' 页':' 题')+' · '+(hidden?'已下架':'可见') : '本章暂无'+kinds[kind]
      state.classList.toggle('off',hidden)
      button.hidden = !count
      button.classList.toggle('restore',hidden)
      button.textContent = hidden ? '恢复' : '下架'
      button.setAttribute('aria-label',button.textContent+kinds[kind])
      button.onclick = () => {
        const action=()=>publish({action:'visibility',chapter:index,kind,hidden:!hidden})
        if(hidden)return action()
        const dialog = $('dialog')
        $('#confirm-title').textContent='从学习端下架'+kinds[kind]+'？'
        $('#confirm-text').textContent=session.names[session.active]+' · '+current.title+'。同学将无法在更新后的目录查看这份资料，已经下载的副本会保留。'
        $('#cancel').onclick=()=>dialog.close()
        $('#confirm').onclick=()=>{dialog.close();action()}
        dialog.showModal()
      }
    }
    const files = $('#files')
    files.replaceChildren()
    for (const f of catalog.files.filter(f=>f.chapter===index)) {
      const item = node('div','','item')
      const info = node('div','')
      info.append(node('strong',f.name),node('p',formatSize(f.size)))
      const remove = node('button','删除','danger')
      remove.dataset.remove = f.id
      remove.setAttribute('aria-label','删除 '+f.name)
      remove.onclick = () => {
        const dialog = $('dialog')
        $('#confirm-title').textContent = '删除这份补充资料？'
        $('#confirm-text').textContent = '将从「'+session.names[session.active]+' · '+current.title+'」删除「'+f.name+'」。恢复时需要重新上传。'
        $('#cancel').onclick = () => dialog.close()
        $('#confirm').onclick = () => {
          dialog.close()
          publish({action:'remove',id:f.id})
        }
        dialog.showModal()
      }
      item.append(node('span',types[f.type] || (f.type===WenLibrary.pptx?'PPTX':'文件'),'file-type'),info,remove)
      files.append(item)
    }
    if (!files.childElementCount) files.append(node('p','本章还没有补充资料。','muted'))
    renderDraft()
  }

  chapter.onchange = () => {
    $('#file-error').textContent = ''
    render()
  }

  $('#file').onchange = e => {
    const file = e.target.files[0]
    if (!file) return
    e.target.value = ''
    let error = ''
    if (file.size > 24*1048576) error = '文件超过 24 MiB，请压缩后再选。'
    else if (!file.size) error = '文件为空，请重新选择。'
    else if (!Object.hasOwn(types,file.type)) error = '仅支持 PDF、JPEG、PNG 和 WebP 文件。'
    $('#file-error').textContent = error
    if (!error) drafts.set(slot(chapter.selectedIndex),file)
    renderDraft()
  }
  $('#clear').onclick = () => {
    drafts.delete(slot(chapter.selectedIndex))
    $('#file-error').textContent = ''
    renderDraft()
  }
  $('#upload').onclick = () => {
    const index = chapter.selectedIndex
    const file = drafts.get(slot(index))
    if (file) publish({action:'add',chapter:index,file})
  }
  $('#refresh').onclick = () => publish()

  async function publish(change) {
    if (busy) return
    busy = true
    check++
    clearTimeout(timer)
    const progress = $('#progress')
    const error = $('#publish-error')
    const controls = $('#manage').querySelectorAll('button,input,select')
    controls.forEach(el=>el.disabled=true)
    progress.textContent = change ? '正在提交变更…' : '正在刷新资料…'
    error.textContent = ''
    try {
      catalog = change ? await session.publish(change,text=>{ progress.textContent=text }) : await session.refresh()
      if (change?.action==='add') drafts.delete(slot(change.chapter))
      render()
      verify()
    } catch (err) {
      error.textContent = err.message || '操作未确认，请先刷新状态。'
      if (session) verify()
    } finally {
      progress.textContent = ''
      controls.forEach(el=>el.disabled=false)
      busy = false
      renderDraft()
    }
  }
})()

async function feedbackRequest(input){
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),14000)
  const sending=input.action==='submit'
  let response,result
  try{
    response=await fetch('https://wenshu-class-uri1r54.yi969832.chatgpt.site/api/feedback',{
      method:'POST',mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      signal:controller.signal,headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(input)
    })
    result=await response.json()
  }catch{
    throw Error(sending?'暂时无法确认送达，文字已留在本页。可换个网络重试，也可以复制后私发给管理员。':'无法连接反馈服务，请切换网络后重试。')
  }finally{clearTimeout(timer)}
  if(!response.ok)throw Error(result?.detail||'反馈服务暂不可用，请稍后重试。')
  if(sending?result?.ok!==true||result.id!==input.id:!Array.isArray(result?.items))
    throw Error('未收到有效确认，请稍后再试。')
  return result
}

window.loadFeedback=async function(password,before,type){
  if(!/^[a-f0-9]{32}$/i.test(password))throw Error('请填写 32 位反馈查看码。可在管理员电脑双击「查看反馈码」获取。')
  return feedbackRequest({action:'list',auth:password.toLowerCase(),type,before})
}

;(() => {
  const manage = document.querySelector('#manage')
  function node(tag, text = '', id = '') {
    const el = document.createElement(tag)
    el.textContent = text
    if (id) el.id = 'feedback-' + id
    return el
  }
  const open = node('button', '学习反馈', 'open')
  open.className = 'primary'
  open.setAttribute('aria-haspopup', 'dialog')
  manage.querySelector('.intro').append(open)

  function entry(item) {
    const card = node('article')
    const meta = node('div')
    const time = node('time', new Date(item.created).toLocaleString('zh-CN', {
      year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false
    }))
    meta.append(node('strong', item.type), node('span', item.chapter>=100?'消防工程学 · '+['全课','绪论','第1章','第2章','第3章','第4章','第6章','第7章','第8章','第12章','第13章'][item.chapter-100]:item.chapter?'安全经济学 · 第 '+item.chapter+' 章':'全站'), time)
    if (item.rating) {
      const stars = node('span', '★'.repeat(item.rating) + '☆'.repeat(5 - item.rating))
      stars.className = 'feedback-stars'
      stars.setAttribute('aria-label', '评分 ' + item.rating + ' 星')
      meta.append(stars)
    }
    card.append(meta, node('p', item.message))
    return card
  }

  open.onclick = () => {
    if (manage.hidden) return
    const dialog = node('dialog', '', 'inbox')
    dialog.setAttribute('aria-labelledby', 'feedback-title')
    const heading = node('div', '', 'heading')
    const close = node('button', '关闭', 'close')
    heading.append(node('h2', '学习反馈', 'title'), close)
    const form = node('form')
    form.autocomplete = 'off'
    const label = node('label', '反馈查看码')
    const password = node('input', '', 'password')
    label.htmlFor = password.id
    password.type = 'password'
    password.autocomplete = 'off'
    password.required = password.autofocus = true
    password.placeholder = '输入反馈查看码'
    const unlock = node('button', '查看反馈', 'unlock')
    unlock.className = 'primary'
    form.append(label, password, node('p', '在管理员电脑双击「查看反馈码」获取。请勿输入课程口令或 GitHub 令牌。'), unlock)
    const tools = node('div', '', 'tools')
    const filter = node('select', '', 'filter')
    filter.setAttribute('aria-label', '按反馈类别筛选')
    filter.add(new Option('全部反馈', ''))
    for (const type of ['内容需求','功能建议','使用体验','问题反馈','其他']) filter.add(new Option(type, type))
    const refresh = node('button', '刷新', 'refresh')
    tools.append(filter, refresh)
    const status = node('p', '', 'status')
    status.setAttribute('role', 'status')
    const error = node('p', '', 'error')
    error.setAttribute('role', 'alert')
    const items = node('div', '', 'items')
    items.tabIndex = 0
    items.setAttribute('aria-label', '反馈列表，按最新提交排列')
    const pages = node('div', '', 'pages')
    const prev = node('button', '上一页', 'prev')
    const page = node('span')
    const next = node('button', '下一页', 'next')
    pages.append(prev, page, next)
    tools.hidden = items.hidden = pages.hidden = true
    dialog.append(heading, form, tools, status, error, items, pages)
    document.body.append(dialog)
    dialog.showModal()

    let code = '', cursors = [undefined], following, category = ''
    async function load(target) {
      if (unlock.disabled || !dialog.open) return
      error.textContent = ''
      if (!form.hidden) {
        code = password.value.trim()
        password.value = ''
        if (!code) {
          code = ''
          error.textContent = '请输入反馈查看码。请勿粘贴 GitHub 令牌。'
          return password.focus()
        }
      }
      password.disabled = unlock.disabled = filter.disabled = refresh.disabled = prev.disabled = next.disabled = true
      status.textContent = '正在读取反馈…'
      try {
        const result = await window.loadFeedback(code, target.at(-1), filter.value)
        if (!dialog.open) return
        items.replaceChildren(...result.items.map(entry))
        category = filter.value
        cursors = target
        following = result.next
        form.hidden = true
        tools.hidden = false
        items.hidden = !result.items.length
        pages.hidden = cursors.length === 1 && !following
        page.textContent = '第 ' + cursors.length + ' 页'
        status.textContent = result.items.length ? '本页 ' + result.items.length + ' 条 · 最新提交在前' :
          (category ? '暂时没有「' + category + '」类反馈。' : '还没有收到反馈。同学在学习端提交后，就能在这里查看。')
        items.scrollTop = dialog.scrollTop = 0
      } catch (e) {
        if (!dialog.open) return
        if (!form.hidden) code = ''
        filter.value = category
        status.textContent = ''
        error.textContent = e.message || '读取失败，请检查网络后重试。'
      } finally {
        password.disabled = unlock.disabled = filter.disabled = refresh.disabled = false
        prev.disabled = cursors.length === 1
        next.disabled = !following
        if (dialog.open && !form.hidden) password.focus()
      }
    }
    form.onsubmit = e => { e.preventDefault(); load([undefined]) }
    filter.onchange = refresh.onclick = () => load([undefined])
    prev.onclick = () => load(cursors.slice(0, -1))
    next.onclick = () => load([...cursors, following])

    function dismiss() {
      code = password.value = ''
      dialog.close()
      dialog.remove()
      items.replaceChildren()
      window.removeEventListener('pagehide', dismiss)
      document.querySelector('#logout').removeEventListener('click', dismiss, true)
    }
    close.onclick = dialog.oncancel = dismiss
    window.addEventListener('pagehide', dismiss)
    document.querySelector('#logout').addEventListener('click', dismiss, true)
  }
})()
