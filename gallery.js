const status = document.querySelector('#catalog-status')
const feature = document.querySelector('#feature')
const list = document.querySelector('#wallpaper-list')
const count = document.querySelector('#wallpaper-count')
const card = document.querySelector('#wallpaper-card')
const dialog = document.querySelector('.preview-dialog')
const video = dialog.querySelector('video')
const previewError = dialog.querySelector('.preview-error')
const catalogUrl = new URL('./catalog.json', import.meta.url)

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
  const { id, title, description, file, poster, width, height, fps, seconds, bytes } = item
  if (
    typeof id !== 'string' || !id || typeof title !== 'string' || !title ||
    typeof description !== 'string' ||
    ![width, height, fps, seconds, bytes].every(value => Number.isFinite(value) && value > 0)
  ) {
    throw new Error('壁纸清单格式无效')
  }
  return {
    id, title, description,
    file: assetUrl(file),
    poster: assetUrl(poster),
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

let lastPreviewButton = null

function openPreview(item, button) {
  lastPreviewButton = button
  dialog.querySelector('h2').textContent = item.title
  setDownload(dialog.querySelector('a'), item)
  previewError.hidden = true
  video.poster = item.poster.href
  video.src = item.file.href
  dialog.showModal()
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    video.play().catch(() => {})
  }
}

dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close())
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
  video.pause()
  video.removeAttribute('src')
  video.removeAttribute('poster')
  video.load()
  lastPreviewButton?.focus()
})
video.addEventListener('error', () => {
  if (dialog.open) previewError.hidden = false
})

function renderFeature(item) {
  const pick = key => feature.querySelector('[data-feature="' + key + '"]')
  pick('poster').src = item.poster.href
  for (const key of ['title', 'description', 'resolution', 'fps', 'duration', 'fileInfo']) {
    pick(key).textContent = item[key]
  }
  setDownload(pick('download'), item)
  pick('preview').addEventListener('click', event => openPreview(item, event.currentTarget))
  feature.hidden = false
}

function renderCard(item) {
  const content = card.content.cloneNode(true)
  const preview = content.querySelector('button')
  preview.setAttribute('aria-label', '播放' + item.title)
  preview.addEventListener('click', event => openPreview(item, event.currentTarget))
  content.querySelector('img').src = item.poster.href
  content.querySelector('h3').textContent = item.title
  content.querySelector('.card-meta').textContent = item.resolution + ' · ' + item.fileInfo
  setDownload(content.querySelector('a'), item)
  list.append(content)
}

try {
  const response = await fetch(catalogUrl)
  if (!response.ok) throw new Error('壁纸清单加载失败')
  const data = await response.json()
  if (data.schemaVersion !== 1 || !Array.isArray(data.wallpapers)) {
    throw new Error('无法识别壁纸清单版本')
  }
  const wallpapers = data.wallpapers.map(loadItem)
  if (wallpapers.length > 0) {
    renderFeature(wallpapers.find(item => item.id === data.featured) ?? wallpapers[0])
    wallpapers.forEach(renderCard)
    count.textContent = wallpapers.length + ' 张'
    count.hidden = false
    status.hidden = true
  } else {
    status.textContent = '壁纸集暂时没有作品。'
  }
} catch {
  status.textContent = '壁纸清单暂时无法加载，请刷新后重试。'
}

