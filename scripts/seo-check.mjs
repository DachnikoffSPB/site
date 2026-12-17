#!/usr/bin/env node
// Автоматический SEO-гейт по инвариантам stit-core/seo-frontend-template.
// Запуск: pnpm seo:check (после pnpm build)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SITE_URL } from '../src/seo/config.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.resolve(__dirname, '../dist')

const errors = []
const fail = (file, msg) => errors.push(`${path.relative(DIST, file)}: ${msg}`)

function walkHtml(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkHtml(full))
    else if (entry.name.endsWith('.html')) out.push(full)
  }
  return out.sort()
}

if (!fs.existsSync(DIST)) {
  console.error('dist/ не найден — сначала запустите pnpm build')
  process.exit(1)
}

const files = walkHtml(DIST)
const titles = new Map()
const descs = new Map()
const indexableCanonicals = new Set()

for (const file of files) {
  const html = fs.readFileSync(file, 'utf8')
  const rel = '/' + path.relative(DIST, file).replace(/\\/g, '/')
  const isNoindex = /<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html)

  // 1. lang="ru"
  if (!/<html[^>]*\blang="ru"/i.test(html)) fail(file, 'нет lang="ru"')

  // 2. Ровно один <title>
  const titleMatches = [...html.matchAll(/<title>([^<]+)<\/title>/gi)]
  if (titleMatches.length !== 1) fail(file, `ожидался 1 <title>, найдено ${titleMatches.length}`)
  else {
    const t = titleMatches[0][1].trim()
    if (!isNoindex) {
      if (t.length > 72) fail(file, `<title> слишком длинный (${t.length} > 72): "${t}"`)
      if (titles.has(t)) fail(file, `дубль <title> с ${titles.get(t)}: "${t}"`)
      titles.set(t, rel)
    }
  }

  // 3. Ровно один <h1>
  const h1Matches = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)]
  if (!rel.startsWith('/admin/') && h1Matches.length !== 1) {
    fail(file, `ожидался 1 <h1>, найдено ${h1Matches.length}`)
  }

  // 4. Нет мёртвого meta keywords
  if (/<meta\s+name="keywords"/i.test(html)) fail(file, 'найден устаревший <meta name="keywords">')

  // 5. Индексируемые страницы
  if (!isNoindex) {
    const descMatch = /<meta\s+name="description"\s+content="([^"]+)"/i.exec(html)
    if (!descMatch) fail(file, 'нет <meta name="description">')
    else {
      const d = descMatch[1].trim()
      if (d.length < 65 || d.length > 185) fail(file, `description вне бюджета (${d.length}): "${d}"`)
      if (descs.has(d)) fail(file, `дубль description с ${descs.get(d)}`)
      descs.set(d, rel)
    }

    const expectedPath = rel === '/index.html' ? '/' : rel.replace(/index\.html$/, '')
    const expectedCanonical = `${SITE_URL}${expectedPath}`
    const canonMatch = /<link\s+rel="canonical"\s+href="([^"]+)"/i.exec(html)
    if (!canonMatch) fail(file, 'нет self-canonical')
    else if (canonMatch[1] !== expectedCanonical) {
      fail(file, `canonical=${canonMatch[1]}, ожидался ${expectedCanonical}`)
    } else {
      indexableCanonicals.add(canonMatch[1])
    }

    // PNG-иконка 192x192 первой
    const firstIcon = /<link\s+rel="icon"[^>]*>/i.exec(html)
    if (!firstIcon || !firstIcon[0].includes('image/png') || !firstIcon[0].includes('/icon-192.png')) {
      fail(file, 'первая иконка должна быть PNG 192×192 (/icon-192.png)')
    }

    // Абсолютный og:image + физический файл в dist/
    const ogImg = /<meta\s+property="og:image"\s+content="([^"]+)"/i.exec(html)
    if (!ogImg) fail(file, 'нет og:image')
    else if (!ogImg[1].startsWith(`${SITE_URL}/`)) fail(file, `og:image не абсолютный на ${SITE_URL}: ${ogImg[1]}`)
    else {
      const imgLocal = path.join(DIST, ogImg[1].slice(SITE_URL.length))
      if (!fs.existsSync(imgLocal)) fail(file, `файл og:image отсутствует в dist: ${ogImg[1]}`)
    }

    // Валидность JSON-LD
    const ldBlocks = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)]
    if (!ldBlocks.length) fail(file, 'нет JSON-LD')
    for (const [, raw] of ldBlocks) {
      try {
        const parsed = JSON.parse(raw)
        if (parsed['@context'] !== 'https://schema.org') fail(file, 'JSON-LD без @context schema.org')
      } catch (e) {
        fail(file, `битый JSON-LD: ${e.message}`)
      }
    }
  }

  // 6. Проверка внутренних ссылок (href, src, srcset)
  const attrRe = /(?:href|src|srcset)="(\/[^"?#]+)(?:[?#][^"]*)?"/gi
  for (const m of html.matchAll(attrRe)) {
    const target = m[1]
    if (target.startsWith('/api/') || target === '/admin' || target === '/admin/') continue
    const fsPath = target.endsWith('/')
      ? path.join(DIST, target, 'index.html')
      : path.join(DIST, target)
    if (!fs.existsSync(fsPath)) {
      fail(file, `битая внутренняя ссылка: ${target}`)
    }
  }

  // 6b. Проверка, что подключён полноценный CSS (не пустой 200-байтный чанк)
  if (!rel.startsWith('/admin/')) {
    const cssLinks = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"/gi)]
    const maxCss = Math.max(0, ...cssLinks.map(([, p]) => (fs.existsSync(path.join(DIST, p)) ? fs.statSync(path.join(DIST, p)).size : 0)))
    if (maxCss < 10000) fail(file, `подключён слишком маленький CSS (${maxCss} B) — проверьте бандл стилей`)
  }
}

// 7. Проверка sitemap.xml
const sitemapPath = path.join(DIST, 'sitemap.xml')
if (!fs.existsSync(sitemapPath)) {
  errors.push('sitemap.xml отсутствует в dist/')
} else {
  const xml = fs.readFileSync(sitemapPath, 'utf8')
  const smUrls = new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]))
  if (/<priority>|<changefreq>/i.test(xml)) errors.push('sitemap.xml содержит мёртвые теги priority/changefreq')
  for (const u of indexableCanonicals) {
    if (!smUrls.has(u)) errors.push(`sitemap.xml не содержит индексируемую страницу ${u}`)
  }
  for (const u of smUrls) {
    if (!indexableCanonicals.has(u)) errors.push(`sitemap.xml содержит лишнюю/noindex страницу ${u}`)
  }
}

// 8. Проверка robots.txt
const robotsPath = path.join(DIST, 'robots.txt')
if (!fs.existsSync(robotsPath)) {
  errors.push('robots.txt отсутствует в dist/')
} else {
  const txt = fs.readFileSync(robotsPath, 'utf8')
  if (/^Host:|^Crawl-delay:/im.test(txt)) errors.push('robots.txt содержит устаревшие Host/Crawl-delay')
  if (!txt.includes(`Sitemap: ${SITE_URL}/sitemap.xml`)) errors.push('robots.txt без абсолютного Sitemap')
  if (!txt.includes('Clean-param:')) errors.push('robots.txt без Clean-param для Яндекса')
}

if (errors.length) {
  console.error(`\n[seo:check] НАЙДЕНО НАРУШЕНИЙ: ${errors.length}\n`)
  for (const e of errors) console.error('  ✗ ' + e)
  process.exit(1)
}

console.log(`[seo:check] OK — проверено ${files.length} HTML-файлов (${indexableCanonicals.size} в sitemap.xml), 0 нарушений (${SITE_URL})`)
