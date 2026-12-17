import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const PORT = Number(process.env.PORT || 3000)
const DATA_DIR = process.env.DATA_DIR || '/data'
const UPLOADS_DIR = process.env.UPLOADS_DIR || '/uploads'
const STORE_PATH = path.join(DATA_DIR, 'store.json')

function readBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (c) => {
      total += c.length
      if (total > maxBytes) {
        reject(new Error('Payload too large'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function sendJson(res, status, data) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(data))
}

function readStore() {
  return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'))
}

function writeStore(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const tmp = STORE_PATH + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  fs.renameSync(tmp, STORE_PATH)
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '').split('?')[0]

  if (urlPath === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, { ok: true })
    return
  }

  if (urlPath === '/api/data' && req.method === 'GET') {
    try {
      sendJson(res, 200, readStore())
    } catch (err) {
      sendJson(res, 500, { error: String(err) })
    }
    return
  }

  if (urlPath === '/api/data' && req.method === 'POST') {
    try {
      const parsed = JSON.parse(await readBody(req))
      if (!parsed || !Array.isArray(parsed.projects) || !Array.isArray(parsed.packages)) {
        sendJson(res, 400, { error: 'Invalid store payload' })
        return
      }
      writeStore(parsed)
      sendJson(res, 200, { ok: true })
    } catch (err) {
      sendJson(res, 400, { error: String(err) })
    }
    return
  }

  if (urlPath === '/api/leads' && req.method === 'POST') {
    try {
      const body = JSON.parse(await readBody(req))
      const store = readStore()
      store.leads = Array.isArray(store.leads) ? store.leads : []
      const lead = {
        id: 'lead_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        created_at: new Date().toISOString(),
        status: 'new',
        name: String(body.name || '').trim(),
        phone: String(body.phone || '').trim(),
        project: String(body.project || '').trim(),
        comment: String(body.comment || '').trim(),
        source: String(body.source || 'Сайт').trim(),
      }
      store.leads.unshift(lead)
      writeStore(store)
      sendJson(res, 200, { ok: true, lead })
    } catch (err) {
      sendJson(res, 400, { error: String(err) })
    }
    return
  }

  if (urlPath === '/api/upload' && req.method === 'POST') {
    try {
      const { filename, dataUrl } = JSON.parse(await readBody(req))
      const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl || '')
      if (!match) {
        sendJson(res, 400, { error: 'Invalid image dataUrl' })
        return
      }
      const extRaw = match[1].toLowerCase().replace('jpeg', 'jpg')
      const ext = /^[a-z0-9]+$/.test(extRaw) ? `.${extRaw}` : '.jpg'
      const base =
        String(filename || 'image')
          .replace(/\.[^.]+$/, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '-')
          .slice(0, 40) || 'image'
      const finalName = `${base}-${Date.now().toString(36)}${ext}`
      fs.mkdirSync(UPLOADS_DIR, { recursive: true })
      fs.writeFileSync(path.join(UPLOADS_DIR, finalName), Buffer.from(match[2], 'base64'))
      sendJson(res, 200, { ok: true, url: `/img/uploads/${finalName}` })
    } catch (err) {
      sendJson(res, 400, { error: String(err) })
    }
    return
  }

  sendJson(res, 404, { error: 'Not found' })
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`dachnikoff-v2 api listening on :${PORT}`)
})
