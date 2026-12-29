'use strict'

;(() => {
  const $ = selector => document.querySelector(selector)
  const chapter = $('#chapter')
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
      chapter.replaceChildren(...session.chapters.map((c,i)=>new Option(c.title,i)))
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
    const file = drafts.get(chapter.selectedIndex)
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
      state.textContent = count ? count+(kind==='pages'?' 页':' 题')+' · '+(hidden?'已下架':'可见') : '本章暂无'+kinds[kind]
      state.classList.toggle('off',hidden)
      button.hidden = !count
      button.classList.toggle('restore',hidden)
      button.textContent = hidden ? '恢复' : '下架'
      button.setAttribute('aria-label',button.textContent+kinds[kind])
      button.onclick = () => publish({action:'visibility',chapter:index,kind,hidden:!hidden})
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
        $('#confirm-text').textContent = '将从「'+current.title+'」删除「'+f.name+'」。恢复时需要重新上传。'
        $('#cancel').onclick = () => dialog.close()
        $('#confirm').onclick = () => {
          dialog.close()
          publish({action:'remove',id:f.id})
        }
        dialog.showModal()
      }
      item.append(node('span',types[f.type] || '文件','file-type'),info,remove)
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
    if (!error) drafts.set(chapter.selectedIndex,file)
    renderDraft()
  }
  $('#clear').onclick = () => {
    drafts.delete(chapter.selectedIndex)
    $('#file-error').textContent = ''
    renderDraft()
  }
  $('#upload').onclick = () => {
    const index = chapter.selectedIndex
    const file = drafts.get(index)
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
      if (change?.action==='add') drafts.delete(change.chapter)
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
