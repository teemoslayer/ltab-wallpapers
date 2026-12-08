import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url)).replace(/[\\/]$/, '')
const port = Number(process.argv[2] ?? 4176)
const prefix = '/ltab-wallpapers/'
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
}

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }

  try {
    const url = new URL(request.url, 'http://localhost')
    if (url.pathname === '/') {
      response.writeHead(302, { Location: prefix }).end()
      return
    }
    if (!url.pathname.startsWith(prefix)) throw new Error('Unknown route')
    const relative = decodeURIComponent(url.pathname.slice(prefix.length)) || 'index.html'
    const file = resolve(root, relative)
    const contentType = types[extname(file)]
    if (!file.startsWith(root + sep) || !contentType) throw new Error('Unknown asset')

    const info = await stat(file)
    if (!info.isFile()) throw new Error('Unknown asset')

    const headers = {
      'Content-Type': contentType,
      'Content-Length': info.size,
      'Cache-Control': 'no-store',
      'Accept-Ranges': 'bytes',
    }
    let start = 0
    let end = info.size - 1
    let statusCode = 200
    if (request.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range)
      if (!match || (!match[1] && !match[2])) {
        response.writeHead(416, { 'Content-Range': 'bytes */' + info.size }).end()
        return
      }
      if (match[1]) {
        start = Number(match[1])
        if (match[2]) end = Math.min(end, Number(match[2]))
      } else {
        start = Math.max(0, info.size - Number(match[2]))
      }
      if (start > end || start >= info.size) {
        response.writeHead(416, { 'Content-Range': 'bytes */' + info.size }).end()
        return
      }
      statusCode = 206
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + info.size
      headers['Content-Length'] = end - start + 1
    }

    response.writeHead(statusCode, headers)
    if (request.method === 'HEAD') response.end()
    else createReadStream(file, { start, end }).on('error', () => response.destroy()).pipe(response)
  } catch {
    response.writeHead(404).end('Not found')
  }
})

server.listen(port, '127.0.0.1', () => {
  console.log('Local http://127.0.0.1:' + server.address().port + prefix)
})

