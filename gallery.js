const status = document.querySelector('#catalog-status')
const feature = document.querySelector('#feature')
const showcase = document.querySelector('#showcase')
const gallery = document.querySelector('#gallery')
const list = document.querySelector('#wallpaper-list')
const count = document.querySelector('#wallpaper-count')
const card = document.querySelector('#wallpaper-card')
const dialog = document.querySelector('.preview-dialog')
const video = dialog.querySelector('video')
const previewError = dialog.querySelector('.preview-error')
const previewLoading = dialog.querySelector('.preview-loading')
const previewProgress = previewLoading.querySelector('progress')
const previewPercent = previewLoading.querySelector('.preview-percent')
const moduleUrl = new URL(import.meta.url)
const catalogUrl = new URL('./catalog.json' + moduleUrl.search, moduleUrl)
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const featureField = key => feature.querySelector('[data-feature="' + key + '"]')
const showcaseField = key => showcase.querySelector('[data-showcase="' + key + '"]')
const galleryField = key => gallery.querySelector('[data-gallery="' + key + '"]')
const previewField = key => dialog.querySelector('[data-preview="' + key + '"]')
const PAGE_SIZE = 6
const THUMB_COUNT = 5
const UNCATEGORIZED = '未分类'

let wallpapers = []
let featuredIndex = 0
let categories = []
let activeCategory = ''
let filtered = []
let page = 0

function assetUrl(path) {
  if (typeof path !== 'string' || !path.startsWith('media/')) {
    throw new Error('无效的壁纸文件路径')
  }
  const url = new URL(path, catalogUrl)
  const mediaFolder = new URL('media/', catalogUrl)
  if (url.origin !== mediaFolder.origin || !url.pathname.startsWith(mediaFolder.pathname)) {
    throw new Error('壁纸文件不在媒体目录')
  }
  return url
}

function loadItem(item) {
  const { id, title, description, file, poster, preview, width, height, fps, seconds, bytes } = item
  if (
    typeof id !== 'string' || !id || typeof title !== 'string' || !title ||
    typeof description !== 'string' ||
    ![width, height, fps, seconds, bytes].every(value => Number.isFinite(value) && value > 0)
  ) {
    throw new Error('壁纸清单格式无效')
  }
  if (preview !== undefined && (!Number.isSafeInteger(preview?.bytes) || preview.bytes <= 0)) {
    throw new Error('预览文件大小无效')
  }
  const category = typeof item.category === 'string' && item.category.trim() || UNCATEGORIZED
  const tags = Array.isArray(item.tags) ? item.tags.filter(tag => typeof tag === 'string') : []
  return {
    id, title, description, bytes, category,
    searchText: [id, title, description, category, ...tags].join(' ').toLowerCase(),
    file: assetUrl(file),
    poster: assetUrl(poster),
    preview: preview && { file: assetUrl(preview.file), bytes: preview.bytes },
    resolution: width + ' × ' + height,
    fps: fps + ' fps',
    duration: seconds + ' 秒',
    fileInfo: 'MP4 · ' + (bytes / 1_000_000).toFixed(2) + ' MB',
  }
}

function setDownload(link, item) {
  link.href = item.file.href
  link.download = item.file.pathname.split('/').at(-1)
  link.setAttribute('aria-label', '下载' + item.title + '原片')
}

let previewSession = null
let previewSequence = null
let lastPreview = null

function setPreviewProgress(received, total) {
  const percent = Math.min(100, Math.floor(received / total * 100))
  if (previewProgress.value === percent) return
  previewProgress.value = percent
  previewPercent.textContent = percent + '%'
}

async function downloadPreview(source, signal) {
  const response = await fetch(source.file, { signal })
  if (!response.ok || !response.body) throw new Error('无法下载预览')

  const reader = response.body.getReader()
  const chunks = []
  let received = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > source.bytes) {
        await reader.cancel()
        throw new Error('预览文件大小与清单不符')
      }
      chunks.push(value)
      if (!signal.aborted) setPreviewProgress(received, source.bytes)
    }
  } finally {
    reader.releaseLock()
  }
  if (received !== source.bytes) throw new Error('预览文件下载不完整')
  return new Blob(chunks, { type: 'video/mp4' })
}

function releasePreview() {
  const session = previewSession
  previewSession = null
  session?.controller.abort()
  video.pause()
  video.controls = false
  video.removeAttribute('src')
  video.removeAttribute('poster')
  video.load()
  if (session?.objectUrl) URL.revokeObjectURL(session.objectUrl)
  previewLoading.hidden = true
}

async function playPreview(item) {
  if (previewSession) releasePreview()
  const source = item.preview ?? item
  const session = { controller: new AbortController(), objectUrl: null }
  previewSession = session
  dialog.querySelector('h2').textContent = item.title
  setDownload(dialog.querySelector('a'), item)
  previewError.hidden = true
  setPreviewProgress(0, source.bytes)
  previewLoading.hidden = false
  video.poster = item.poster.href

  try {
    const blob = lastPreview?.url === source.file.href
      ? lastPreview.blob
      : await downloadPreview(source, session.controller.signal)
    if (previewSession !== session || !dialog.open) return
    lastPreview = { url: source.file.href, blob }
    session.objectUrl = URL.createObjectURL(blob)
    video.src = session.objectUrl
    video.controls = true
    previewLoading.hidden = true
    if (!reducedMotion.matches) {
      video.play().catch(() => {})
    }
  } catch {
    if (previewSession !== session || !dialog.open) return
    previewLoading.hidden = true
    previewError.hidden = false
  }
}

function openPreview(item, button, items) {
  if (dialog.open) return
  previewSequence = { items, button, index: items.indexOf(item) }
  dialog.querySelector('h2').textContent = item.title
  dialog.showModal()
  dialog.querySelector('.dialog-navigation').hidden = items.length < 2
  previewField('position').textContent = positionText(previewSequence.index, items.length)
  playPreview(item)
}

function changePreview(step) {
  if (!dialog.open || !previewSequence || previewSequence.items.length < 2) return
  const { items, index } = previewSequence
  previewSequence.index = wrap(index + step, items.length)
  previewField('position').textContent = positionText(previewSequence.index, items.length)
  playPreview(items[previewSequence.index])
}

dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close())
previewField('previous').addEventListener('click', () => changePreview(-1))
previewField('next').addEventListener('click', () => changePreview(1))
dialog.querySelector('.dialog-navigation').addEventListener('keydown', event => handleArrowKeys(event, changePreview))
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return
  const bounds = dialog.getBoundingClientRect()
  if (
    event.clientX < bounds.left || event.clientX > bounds.right ||
    event.clientY < bounds.top || event.clientY > bounds.bottom
  ) {
    dialog.close()
  }
})
dialog.addEventListener('close', () => {
  if (dialog.open) return
  releasePreview()
  previewSequence?.button.focus()
  previewSequence = null
})
video.addEventListener('error', () => {
  if (!dialog.open || video.src !== previewSession?.objectUrl) return
  lastPreview = null
  previewError.hidden = false
})

function wrap(index, length) {
  return (index + length) % length
}

function positionText(index, length) {
  return (index + 1) + ' / ' + length
}

function handleArrowKeys(event, change) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  change(event.key === 'ArrowLeft' ? -1 : 1)
}

function renderThumbnails(index) {
  const strip = showcaseField('thumbs')
  const start = Math.max(0, Math.min(index - Math.floor(THUMB_COUNT / 2), wallpapers.length - THUMB_COUNT))
  const visible = wallpapers.slice(start, start + THUMB_COUNT)
  if (strip.dataset.start !== String(start)) {
    strip.dataset.start = start
    const focused = strip.contains(document.activeElement)
    strip.replaceChildren(...visible.map((item, offset) => {
      const button = document.createElement('button')
      const image = document.createElement('img')
      button.className = 'showcase-thumb'
      button.type = 'button'
      button.title = item.title
      button.setAttribute('aria-label', '展示' + item.title)
      image.alt = ''
      image.width = 160
      image.height = 90
      image.decoding = 'async'
      image.src = item.poster.href
      button.append(image)
      button.addEventListener('click', () => selectFeature(start + offset))
      return button
    }))
    if (focused) strip.children[index - start].focus()
  }
  for (const [offset, thumb] of Array.from(strip.children).entries()) {
    thumb.setAttribute('aria-pressed', String(start + offset === index))
  }
}

function selectFeature(index) {
  featuredIndex = wrap(index, wallpapers.length)
  const item = wallpapers[featuredIndex]
  featureField('poster').src = item.poster.href
  for (const key of ['title', 'description', 'category']) {
    featureField(key).textContent = item[key]
  }
  featureField('specs').textContent = [item.resolution, item.fps, item.duration, item.fileInfo].join(' · ')
  setDownload(featureField('download'), item)
  showcaseField('position').textContent = positionText(featuredIndex, wallpapers.length)
  showcaseField('announcement').textContent = '正在展示' + item.title + '，' + positionText(featuredIndex, wallpapers.length)
  renderThumbnails(featuredIndex)
}

function renderCard(item) {
  const content = card.content.cloneNode(true)
  const preview = content.querySelector('button')
  preview.setAttribute('aria-label', '播放' + item.title)
  preview.addEventListener('click', event => openPreview(item, event.currentTarget, filtered))
  content.querySelector('img').src = item.poster.href
  content.querySelector('h3').textContent = item.title
  content.querySelector('.card-meta').textContent = item.category + ' · ' + item.resolution + ' · ' + item.fileInfo
  setDownload(content.querySelector('a'), item)
  return content
}

function renderCategories() {
  const categoryList = galleryField('categories')
  if (categories.length === 1 && categories[0] === UNCATEGORIZED) {
    categoryList.hidden = true
    return
  }
  categoryList.replaceChildren(...['', ...categories].map(category => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'category-chip'
    button.dataset.category = category
    button.textContent = category || '全部主题'
    button.addEventListener('click', () => {
      activeCategory = category
      filterGallery()
    })
    return button
  }))
}

function filterGallery() {
  const terms = galleryField('search').value.toLowerCase().trim().split(/\s+/).filter(Boolean)
  filtered = wallpapers.filter(item => (!activeCategory || activeCategory === item.category) &&
    terms.every(term => item.searchText.includes(term)))
  page = 0
  for (const chip of galleryField('categories').children) {
    chip.setAttribute('aria-pressed', String(chip.dataset.category === activeCategory))
  }
  count.textContent = filtered.length + ' 张' + (filtered.length !== wallpapers.length ? ' / 共 ' + wallpapers.length + ' 张' : '')
  renderPage()
}

function renderPage() {
  const pages = Math.ceil(filtered.length / PAGE_SIZE)
  const start = page * PAGE_SIZE
  list.replaceChildren(...filtered.slice(start, start + PAGE_SIZE).map(renderCard))
  galleryField('empty').hidden = filtered.length > 0
  galleryField('pagination').hidden = pages < 2
  galleryField('position').textContent = pages ? '第 ' + (page + 1) + ' / ' + pages + ' 页' : ''
  galleryField('previous').disabled = page < 1
  galleryField('next').disabled = page >= pages - 1
}

function changePage(step) {
  const nextPage = page + step
  if (nextPage < 0 || nextPage * PAGE_SIZE >= filtered.length) return
  page = nextPage
  renderPage()
  list.querySelector('.card-preview').focus({ preventScroll: true })
  gallery.scrollIntoView({ block: 'start' })
}

try {
  const response = await fetch(catalogUrl, { cache: 'no-cache' })
  if (!response.ok) throw new Error('壁纸清单加载失败')
  const data = await response.json()
  if (data.schemaVersion !== 1 || !Array.isArray(data.wallpapers)) {
    throw new Error('无法识别壁纸清单版本')
  }
  wallpapers = data.wallpapers.map(loadItem)
  if (wallpapers.length > 0) {
    categories = [...new Set(wallpapers.map(item => item.category))]
    selectFeature(Math.max(0, wallpapers.findIndex(item => item.id === data.featured)))
    renderCategories()
    filterGallery()
    showcase.hidden = false
    gallery.hidden = false
    showcaseField('controls').hidden = wallpapers.length < 2
    status.hidden = true
  } else {
    status.textContent = '壁纸集暂时没有作品。'
  }
} catch {
  status.textContent = '壁纸清单暂时无法加载，请刷新后重试。'
}

featureField('preview').addEventListener('click', event => openPreview(wallpapers[featuredIndex], event.currentTarget, wallpapers))
showcaseField('previous').addEventListener('click', () => selectFeature(featuredIndex - 1))
showcaseField('next').addEventListener('click', () => selectFeature(featuredIndex + 1))
showcaseField('shuffle').addEventListener('click', () => {
  const step = 1 + Math.floor(Math.random() * (wallpapers.length - 1))
  selectFeature(featuredIndex + step)
})
showcaseField('controls').addEventListener('keydown', event => handleArrowKeys(event, step => selectFeature(featuredIndex + step)))
galleryField('search').addEventListener('input', filterGallery)
galleryField('previous').addEventListener('click', () => changePage(-1))
galleryField('next').addEventListener('click', () => changePage(1))
galleryField('reset').addEventListener('click', () => {
  activeCategory = ''
  galleryField('search').value = ''
  filterGallery()
  galleryField('search').focus()
})

