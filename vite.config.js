import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { generateSeoDist } from './src/seo/prerender.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const STORE_PATH = path.resolve(__dirname, 'src/data/store.json')
const UPLOADS_DIR = path.resolve(__dirname, 'public/img/uploads')

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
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
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true })
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf8')
}

function attachApi(middlewares) {
  middlewares.use(async (req, res, next) => {
    const urlPath = (req.url || '').split('?')[0]

    if (urlPath === '/admin.html') {
      res.statusCode = 302
      res.setHeader('Location', '/admin')
      res.end()
      return
    }

    if (urlPath === '/admin' || urlPath === '/admin/') {
      req.url = '/admin/index.html'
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
        const raw = await readBody(req)
        const parsed = JSON.parse(raw)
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
        const raw = await readBody(req)
        const body = JSON.parse(raw)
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
        const raw = await readBody(req)
        const { filename, dataUrl } = JSON.parse(raw)
        const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl || '')
        if (!match) {
          sendJson(res, 400, { error: 'Invalid image dataUrl' })
          return
        }
        const extRaw = match[1].toLowerCase().replace('jpeg', 'jpg')
        const ext = /^[a-z0-9]+$/.test(extRaw) ? `.${extRaw}` : '.jpg'
        const base = String(filename || 'image')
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

    next()
  })
}

function dachnikoffApiPlugin() {
  return {
    name: 'dachnikoff-api',
    configureServer(server) {
      attachApi(server.middlewares)
    },
    configurePreviewServer(server) {
      attachApi(server.middlewares)
    },
  }
}

function seoPrerenderPlugin() {
  return {
    name: 'dachnikoff-seo-prerender',
    closeBundle() {
      generateSeoDist(path.resolve(__dirname, 'dist'), STORE_PATH)
    },
  }
}

export default defineConfig({
  plugins: [dachnikoffApiPlugin(), seoPrerenderPlugin()],
  build: {
    target: 'esnext',
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        admin: path.resolve(__dirname, 'admin/index.html'),
        page: path.resolve(__dirname, '_page-entry.html'),
      },
    },
  },
})
