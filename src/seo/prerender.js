import fs from 'node:fs'
import path from 'node:path'
import {
  CATEGORIES,
  CLEAN_PARAMS,
  OG_DEFAULT_IMAGE,
  ORG,
  SITE_BRAND_SHORT,
  SITE_ICON_PNG,
  SITE_ICON_SVG,
  SITE_LOGO_PATH,
  SITE_NAME,
  SITE_URL,
  absoluteUrl,
} from './config.js'

const NB = '\u00A0'
const OPT_IMG_RE = /^\/img\/(photos|renders)\/([^/?#]+)\.(jpe?g|png)(\?.*)?$/i

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const rub = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/\s/g, NB) + NB + '₽'
const serializeJsonLd = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c')

const webpOf = (url, thumb = false) => {
  const m = OPT_IMG_RE.exec(url || '')
  return m ? `/img/opt/${thumb ? 'thumbs/' : ''}${m[1]}/${m[2]}.webp` : null
}

const picHtml = (url, alt, { thumb = false, lazy = true, fetchHigh = false, attrs = '' } = {}) => {
  const wp = webpOf(url, thumb)
  const load = lazy ? ' loading="lazy"' : ''
  const prio = fetchHigh ? ' fetchpriority="high"' : ''
  const imgTag = `<img src="${esc(url)}" alt="${esc(alt)}"${load}${prio} decoding="async"${attrs ? ' ' + attrs : ''} />`
  return wp ? `<picture><source type="image/webp" srcset="${esc(wp)}" />${imgTag}</picture>` : imgTag
}

function getPackRate(p, pk) {
  return p?.custom_tariffs && Number(p.tariffs?.[pk.id]) > 0
    ? Number(p.tariffs[pk.id])
    : Number(pk.price_from_rub_m2 || 0)
}

function enrichProjects(store) {
  const packages = store.packages || []
  const orderedPacks = ['outer', 'turnkey', 'warm']
    .map((id) => packages.find((pk) => pk.id === id))
    .filter(Boolean)

  const raw = (store.projects || [])
    .filter((p) => p.is_visible !== false)
    .sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99))

  const shortOf = (p) => p.code.replace('ДФФ ', '').replace(/\s.*$/, '').replace('-', '‑')
  const dupShorts = new Set(raw.map(shortOf).filter((c, i, arr) => arr.indexOf(c) !== i))

  const projects = raw.map((p) => {
    const short = shortOf(p)
    const word = p.slug.includes('barn') || /барн/i.test(p.code) ? 'Барнхаус' : p.type === 'banya' ? 'Баня' : 'Дом'
    const rates = orderedPacks.map((pk) => getPackRate(p, pk)).filter((r) => r > 0)
    const minRate = rates.length ? Math.min(...rates) : 0
    const maxRate = rates.length ? Math.max(...rates) : 0
    const priceMin = Math.round((Number(p.area_m2) || 0) * minRate)
    const priceMax = Math.round((Number(p.area_m2) || 0) * maxRate)
    const photos = (p.photos?.length ? p.photos : [p.render]).filter(Boolean)
    const builtPhotos = (p.built_house?.photos || []).filter(Boolean)
    const built = p.built_house && builtPhotos.length ? { place: p.built_house.place || 'Ленобласть', photos: builtPhotos } : null
    const plans = (p.plans || []).filter((pl) => pl?.src)
    const sizeClean = String(p.size || '').replace(/\s+/g, ' ').trim()
    const isDup = dupShorts.has(short) && word !== 'Барнхаус'
    return {
      ...p,
      short,
      word,
      isDup,
      sizeClean,
      priceMin,
      priceMax,
      bg: p.render || photos[0] || '/img/renders/kd183.jpg',
      photos,
      built,
      builtPhoto: built ? built.photos[0] : null,
      plans,
    }
  })

  return { projects, orderedPacks }
}

const specsText = (p) =>
  `${p.type === 'banya' ? 'Баня' : `${p.floors}${NB}${p.floors === 1 ? 'этаж' : 'этажа'}`} · ${p.sizeClean}`

/* ---------- JSON-LD фабрики с единым @id (как в stit-core/seo-frontend-template) ---------- */
const orgId = () => `${SITE_URL}/#org`
const websiteId = () => `${SITE_URL}/#website`
const orgRef = () => ({ '@type': 'Organization', '@id': orgId(), name: ORG.shortName })
const websiteRef = () => ({ '@type': 'WebSite', '@id': websiteId(), name: ORG.shortName })

function buildOrgNode(type = 'HomeAndConstructionBusiness') {
  return {
    '@context': 'https://schema.org',
    '@type': type,
    '@id': orgId(),
    name: ORG.name,
    url: absoluteUrl('/'),
    logo: absoluteUrl(SITE_LOGO_PATH),
    image: absoluteUrl(OG_DEFAULT_IMAGE.path),
    description: `Строительство каркасных домов, барнхаусов и бань под ключ в Санкт-Петербурге и Ленинградской области по ${ORG.standard} с ${ORG.foundingDate} года.`,
    telephone: ORG.telephone,
    foundingDate: ORG.foundingDate,
    areaServed: ORG.areaServed,
    priceRange: ORG.priceRange,
    address: {
      '@type': 'PostalAddress',
      addressCountry: ORG.address.country,
      addressRegion: ORG.address.region,
      addressLocality: ORG.address.locality,
      streetAddress: ORG.address.street,
    },
    openingHoursSpecification: {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      opens: ORG.hours.opens,
      closes: ORG.hours.closes,
    },
    sameAs: ORG.sameAs,
  }
}

function buildWebSiteNode() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': websiteId(),
    name: ORG.shortName,
    url: absoluteUrl('/'),
    inLanguage: 'ru',
    publisher: orgRef(),
  }
}

function buildBreadcrumbNode(crumbs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: c.name,
      ...(c.href ? { item: absoluteUrl(c.href) } : {}),
    })),
  }
}

function buildFaqNode(faqItems) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map((it) => ({
      '@type': 'Question',
      name: it.q,
      acceptedAnswer: { '@type': 'Answer', text: it.a },
    })),
  }
}

/* ---------- Общие части HTML-оболочки ---------- */
function renderHead({ title, description, path: pagePath, ogImage = OG_DEFAULT_IMAGE, noindex = false, cssHref, jsHref, jsonLd = [] }) {
  const canonical = absoluteUrl(pagePath)
  const ogImgUrl = absoluteUrl(ogImage.path)
  const ogW = ogImage.width || 1200
  const ogH = ogImage.height || 630
  const ogAlt = ogImage.alt || title

  const metaIndex = noindex
    ? `  <meta name="robots" content="noindex, nofollow" />`
    : `  <link rel="canonical" href="${esc(canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="ru_RU" />
  <meta property="og:site_name" content="${esc(SITE_NAME)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(canonical)}" />
  <meta property="og:image" content="${esc(ogImgUrl)}" />
  <meta property="og:image:width" content="${ogW}" />
  <meta property="og:image:height" content="${ogH}" />
  <meta property="og:image:alt" content="${esc(ogAlt)}" />
  <meta name="twitter:card" content="summary_large_image" />`

  const ldScripts = jsonLd
    .map((node) => `  <script type="application/ld+json">${serializeJsonLd(node)}</script>`)
    .join('\n')

  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="theme-color" content="#262E22" />
${metaIndex}
  <link rel="icon" type="image/png" sizes="192x192" href="${SITE_ICON_PNG}" />
  <link rel="icon" type="image/svg+xml" href="${SITE_ICON_SVG}" />
  <link rel="apple-touch-icon" href="${SITE_ICON_PNG}" />
${ldScripts}
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter+Tight:ital,wght@0,400;0,500;0,600;1,300;1,400&family=Inter:wght@400;500;600&display=swap" rel="stylesheet" />
  <link rel="stylesheet" crossorigin href="${esc(cssHref)}" />
  <script type="module" crossorigin src="${esc(jsHref)}"></script>
</head>`
}

function renderHeader(activePath = '') {
  const navItems = [
    { href: '/proekty/', label: 'Проекты' },
    { href: '/postroennye-doma/', label: 'Построенные дома' },
    { href: '/komplektacii/', label: 'Комплектации' },
    { href: '/kontakty/', label: 'Контакты' },
  ]
  return `  <header class="hdr is-solid" data-hdr>
    <a class="logo" href="/" aria-label="${esc(SITE_BRAND_SHORT)} — на главную">
      <img class="logo__mark logo__mark--ink" src="/brand/dachnik-ink.svg" alt="" width="84" height="46" />
      <img class="logo__word logo__word--ink" src="/brand/wordmark-ink.svg" alt="${esc(SITE_BRAND_SHORT)}" width="150" height="30" />
    </a>
    <nav class="nav" aria-label="Основное меню" data-nav>
      ${navItems.map((n) => `<a href="${n.href}"${activePath.startsWith(n.href) ? ' class="is-on" aria-current="page"' : ''}>${n.label}</a>`).join('\n      ')}
    </nav>
    <div class="hdr__r">
      <a class="hdr__tel" href="${ORG.telephoneHref}">${ORG.telephoneDisplay}</a>
      <a class="btn btn--ink" href="#contact">Рассчитать дом <span class="btn__ic">›</span></a>
      <button class="burger" type="button" aria-label="Открыть меню" aria-expanded="false" data-burger><span></span><span></span></button>
    </div>
  </header>`
}

function renderFooter() {
  return `  <footer class="ftr">
    <div class="ftr__top">
      <a class="logo logo--lg" href="/" aria-label="${esc(SITE_BRAND_SHORT)} — на главную">
        <img class="logo__mark" src="/brand/dachnik-ink.svg" alt="" width="84" height="46" />
        <img class="logo__word" src="/brand/wordmark-ink.svg" alt="${esc(SITE_BRAND_SHORT)}" width="150" height="30" />
      </a>
      <nav class="ftr__nav" aria-label="Разделы сайта">
        <a href="/proekty/">Все проекты</a>
        <a href="/proekty/odnoetazhnye/">Одноэтажные дома</a>
        <a href="/proekty/dvuhetazhnye/">Двухэтажные дома</a>
        <a href="/proekty/barnhausy/">Барнхаусы</a>
        <a href="/proekty/bani/">Каркасные бани</a>
      </nav>
      <nav class="ftr__nav" aria-label="О компании">
        <a href="/postroennye-doma/">Построенные дома</a>
        <a href="/komplektacii/">Комплектации и цены</a>
        <a href="/kontakty/">Контакты и выставка</a>
        <a href="${ORG.telephoneHref}">${ORG.telephoneDisplay}</a>
        <a href="${ORG.vkUrl}" target="_blank" rel="noopener">ВКонтакте ↗</a>
      </nav>
    </div>
    <div class="ftr__bot">
      <span>© ${ORG.foundingDate}–2026 ${ORG.name} · ${ORG.address.display}</span>
      <a href="/kontakty/">Связаться с нами</a>
    </div>
  </footer>`
}

function renderBreadcrumbs(crumbs) {
  return `    <nav class="bc" aria-label="Хлебные крошки">
      <ol class="bc__list">
        ${crumbs
          .map((c, idx) =>
            c.href && idx < crumbs.length - 1
              ? `<li><a href="${c.href}">${esc(c.name)}</a></li>`
              : `<li aria-current="page">${esc(c.name)}</li>`,
          )
          .join('\n        ')}
      </ol>
    </nav>`
}

function renderProjectCard(p, { homeAttr = false } = {}) {
  const extra = homeAttr
    ? ` data-slug="${esc(p.slug)}" data-order="${p.sort_order}" data-price="${p.priceMin}" data-area="${p.area_m2}"`
    : ''
  return `<a class="card" href="/proekty/${esc(p.slug)}/"${extra}>
    <div class="card__stage">
      ${p.built ? '<span class="card__badge card__badge--built">Построен</span>' : `<span class="card__badge">${esc(p.word)}</span>`}
      ${picHtml(p.bg, `${p.word} ${p.short} — каркасный дом ${p.area_m2} м²`, { thumb: true })}
    </div>
    <div class="card__body">
      <div><h3 class="card__code">${esc(p.short)}</h3><span class="card__specs">${p.area_m2}${NB}м² · ${specsText(p)}</span></div>
      <div class="card__price"><small>от</small>${rub(p.priceMin)}</div>
    </div>
  </a>`
}

function renderLeadSection({ title = 'Рассчитаем <em>ваш</em> дом', projectName = '', source = 'Страница сайта' } = {}) {
  return `    <section class="sec cta" id="contact">
      <div class="frame cta__frame">
        <div class="cta__l">
          <img class="cta__house" src="/img/cut/kd81-barn.webp?v=4" alt="" loading="lazy" decoding="async" />
          <p class="kicker kicker--light">Заявка</p>
          <h2 class="h2 h2--light">${title}</h2>
          <p class="cta__p">Оставьте телефон — перезвоним, уточним участок и комплектацию и пришлём смету. Водосточная система — в подарок.</p>
          <a class="cta__tel" href="${ORG.telephoneHref}">${ORG.telephoneDisplay}</a>
        </div>
        <form class="form" data-form data-source="${esc(source)}" data-default-project="${esc(projectName)}" novalidate>
          <label class="fld"><span>Имя</span><input name="name" autocomplete="name" placeholder="Как к вам обращаться" /></label>
          <label class="fld"><span>Телефон *</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 (___) ___-__-__" required /></label>
          ${projectName ? `<label class="fld"><span>Проект</span><input name="project" value="${esc(projectName)}" /></label>` : ''}
          <label class="fld"><span>Комментарий</span><textarea name="comment" rows="3" placeholder="Участок, сроки, пожелания"></textarea></label>
          <label class="chk"><input type="checkbox" name="consent" /><span>Согласен на обработку персональных данных (152-ФЗ)</span></label>
          <button class="btn btn--ink btn--wide" type="submit">Получить смету <span class="btn__ic">›</span></button>
          <p class="form__msg" role="status" data-msg></p>
        </form>
      </div>
    </section>`
}

function renderLightbox() {
  return `  <dialog class="lb" data-lb aria-label="Просмотр фотографии">
    <div class="lb__top">
      <div class="lb__info">
        <span class="lb__count" data-lb-count>1 / 1</span>
        <span class="lb__cap" data-lb-cap></span>
      </div>
      <div class="lb__tools">
        <button class="lb__btn lb__btn--x" type="button" data-lb-close aria-label="Закрыть">×</button>
      </div>
    </div>
    <div class="lb__stage" data-lb-stage>
      <img class="lb__img" data-lb-img src="" alt="" draggable="false" />
    </div>
    <button class="lb__nav lb__nav--l" type="button" data-lb-prev aria-label="Предыдущее фото">‹</button>
    <button class="lb__nav lb__nav--r" type="button" data-lb-next aria-label="Следующее фото">›</button>
  </dialog>`
}

function renderCategoryLinks(activeSlug = '') {
  return `<nav class="seo-cats" aria-label="Категории проектов">
      <a class="chip${activeSlug === '' ? ' is-on' : ''}" href="/proekty/">Все проекты</a>
      ${CATEGORIES.map((c) => `<a class="chip${activeSlug === c.slug ? ' is-on' : ''}" href="/proekty/${c.slug}/">${esc(c.navLabel)}</a>`).join('\n      ')}
    </nav>`
}

/* ---------- Генераторы страниц ---------- */
function buildCatalogPage({ projects, orderedPacks, cssHref, jsHref, category = null }) {
  const pagePath = category ? `/proekty/${category.slug}/` : '/proekty/'
  const list = category ? projects.filter(category.filter) : projects
  const title = category
    ? category.title
    : 'Проекты каркасных домов в СПб и ЛО — цены | СК «Дачникофф»'
  const description = category
    ? category.description
    : `Каталог из ${projects.length} типовых проектов каркасных домов, барнхаусов и бань под ключ в СПб и Ленобласти: планировки, фото построенных объектов, цены от 20 000 ₽/м².`
  const h1 = category ? category.h1 : 'Проекты каркасных домов и бань под ключ в СПб и ЛО'
  const lead = category
    ? category.lead
    : `Выберите типовой проект из каталога СК «Дачникофф» или адаптируйте планировку под ваш участок. Строим из доски камерной сушки по ${ORG.standard} с гарантией ${ORG.warranty}.`

  const crumbs = category
    ? [{ name: 'Главная', href: '/' }, { name: 'Проекты', href: '/proekty/' }, { name: category.navLabel }]
    : [{ name: 'Главная', href: '/' }, { name: 'Проекты' }]

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      url: absoluteUrl(pagePath),
      name: title,
      description,
      inLanguage: 'ru',
      isPartOf: websiteRef(),
      publisher: orgRef(),
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: list.length,
        itemListElement: list.map((p, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: absoluteUrl(`/proekty/${p.slug}/`),
          name: `${p.word} ${p.code} (${p.area_m2} м²)`,
        })),
      },
    },
    buildBreadcrumbNode(crumbs),
  ]

  const body = `
<body class="seo-page">
${renderHeader('/proekty/')}
  <main class="sp-main">
    <section class="sec sp-head">
${renderBreadcrumbs(crumbs)}
      <h1 class="h2 sp-h1">${esc(h1)}</h1>
      <p class="sp-lead">${esc(lead)}</p>
      ${renderCategoryLinks(category ? category.slug : '')}
    </section>

    <section class="sec sp-sec">
      <div class="cat__grid">
        ${list.map((p) => renderProjectCard(p)).join('\n        ')}
      </div>
    </section>

    <section class="sec sp-sec">
      <div class="packs__head">
        <p class="kicker">Комплектации</p>
        <h2 class="h2">Любой проект — в&nbsp;трёх <em>степенях</em> готовности</h2>
      </div>
      <div class="packs__grid">
        ${orderedPacks
          .map(
            (pk, i) => `<a href="/komplektacii/" class="pack${pk.id === 'warm' ? ' pack--deep' : ''}">
          <span class="pack__num">0${i + 1}${pk.alias ? ' · ' + esc(pk.alias) : ''}</span>
          <h3 class="pack__name">${esc(pk.name)}</h3>
          <p class="pack__text">${esc(pk.purpose)}</p>
          <ul>
            <li><span>Утепление стен</span>${esc(pk.insulation ? pk.insulation.walls : 'без утепления')}</li>
            <li><span>Кровля</span>${esc(pk.roof)}</li>
            <li><span>Фасад</span>${esc(pk.facade.replace(', окрашена на производстве', ''))}</li>
          </ul>
          <div class="pack__price"><div><small>от, за м²</small><b>${Number(pk.price_from_rub_m2).toLocaleString('ru-RU').replace(/\s/g, NB)}${NB}₽</b></div><span class="arrow">›</span></div>
        </a>`,
          )
          .join('\n        ')}
      </div>
    </section>

${renderLeadSection({ title: 'Подберём проект <em>под ваш участок</em>', source: `Каталог: ${h1}` })}
  </main>
${renderFooter()}
${renderLightbox()}
</body>
</html>`

  return renderHead({ title, description, path: pagePath, cssHref, jsHref, jsonLd }) + body
}

function buildProjectPage({ p, allProjects, orderedPacks, cssHref, jsHref }) {
  const pagePath = `/proekty/${p.slug}/`
  const sizeHint = p.isDup ? `, ${p.sizeClean}` : ''
  const title =
    p.type === 'banya'
      ? `Баня ${p.short} (${p.area_m2} м²) — проект под ключ в СПб | Дачникофф`
      : p.word === 'Барнхаус'
        ? `Барнхаус ${p.short} (${p.area_m2} м²) — проект в СПб и ЛО | Дачникофф`
        : `Проект ${p.short} (${p.area_m2} м²${sizeHint}) — каркасный дом | Дачникофф`

  const feats = p.features?.length ? `, особенности: ${p.features.join(', ')}` : ''
  const builtHint = p.built ? ` Построенный объект: ${p.built.place}.` : ''
  const description = `${p.word} ${p.code} площадью ${p.area_m2} м² (${p.sizeClean}) под ключ в СПб и ЛО — от ${rub(p.priceMin).replace(/\u00A0/g, ' ')}${feats}.${builtHint} Гарантия 3 года.`

  const h1 =
    p.type === 'banya'
      ? `Каркасная баня ${p.code} (${p.area_m2} м²) под ключ в СПб и ЛО`
      : p.word === 'Барнхаус'
        ? `Каркасный барнхаус ${p.code} (${p.area_m2} м²) под ключ в СПб и ЛО`
        : `Каркасный дом ${p.code} (${p.area_m2} м²${sizeHint}) под ключ в СПб и ЛО`

  const categoryMatch = CATEGORIES.find((c) => c.filter(p))
  const crumbs = categoryMatch
    ? [
        { name: 'Главная', href: '/' },
        { name: 'Проекты', href: '/proekty/' },
        { name: categoryMatch.navLabel, href: `/proekty/${categoryMatch.slug}/` },
        { name: p.code },
      ]
    : [{ name: 'Главная', href: '/' }, { name: 'Проекты', href: '/proekty/' }, { name: p.code }]

  const media = [
    ...p.photos.map((src, i) => ({ src, cap: i === 0 ? `Визуализация ${p.code}` : `Визуализация ${i + 1}` })),
    ...(p.built ? p.built.photos.map((src) => ({ src, cap: `Построен: ${p.built.place}` })) : []),
  ]
  const ogImgPath = p.builtPhoto || p.bg

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: `${p.word} ${p.code} (${p.area_m2} м²)`,
      sku: p.slug,
      description,
      image: media.slice(0, 4).map((m) => absoluteUrl(m.src)),
      brand: orgRef(),
      offers: {
        '@type': 'AggregateOffer',
        priceCurrency: 'RUB',
        lowPrice: p.priceMin,
        highPrice: p.priceMax,
        offerCount: orderedPacks.length,
        availability: 'https://schema.org/InStock',
        url: absoluteUrl(pagePath),
        seller: orgRef(),
      },
    },
    buildBreadcrumbNode(crumbs),
  ]

  const rows = [
    ['Площадь', `${p.area_m2}${NB}м²`],
    ['Размер', p.sizeClean.replace(/\s+м$/, `${NB}м`)],
    p.type === 'banya' ? ['Тип', 'Каркасная баня'] : ['Этажность', `${p.floors}${NB}${p.floors === 1 ? 'этаж' : 'этажа'}`],
    p.bedrooms ? ['Спальни', String(p.bedrooms)] : null,
    p.built ? ['Реализация', p.built.place] : null,
  ].filter(Boolean)

  const similar = allProjects
    .filter((x) => x.slug !== p.slug && x.type === p.type)
    .sort((a, b) => Math.abs(a.area_m2 - p.area_m2) - Math.abs(b.area_m2 - p.area_m2))
    .slice(0, 3)

  const defaultPack = orderedPacks[0]
  const defaultTotal = defaultPack ? Math.round(p.area_m2 * getPackRate(p, defaultPack)) : p.priceMin

  const body = `
<body class="seo-page">
${renderHeader('/proekty/')}
  <main class="sp-main">
    <section class="sec sp-head">
${renderBreadcrumbs(crumbs)}
      <h1 class="h2 sp-h1">${esc(h1)}</h1>
    </section>

    <section class="sec sp-sec">
      <div class="dp__hero">
        <div class="dp__col-media">
          <figure class="dp__media" data-sp-zoom role="button" tabindex="0" aria-label="Открыть фото в большом размере">
            <img data-sp-img data-sp-full="${esc(webpOf(media[0].src, false) || media[0].src)}" src="${esc(webpOf(media[0].src, false) || media[0].src)}" alt="${esc(`${p.word} ${p.code}: ${media[0].cap}`)}" fetchpriority="high" decoding="async" />
            <figcaption data-sp-cap>${esc(media[0].cap)}</figcaption>
            <span class="dp__zoom-hint" aria-hidden="true">Увеличить</span>
          </figure>
          ${
            media.length > 1
              ? `<div class="dp__thumbs">
            ${media
              .map(
                (m, k) =>
                  `<button type="button" data-sp-thumb="${k}" data-sp-src="${esc(webpOf(m.src, false) || m.src)}" data-sp-cap="${esc(m.cap)}" aria-pressed="${k === 0}" aria-label="${esc(m.cap)}">${picHtml(m.src, '', { thumb: true })}</button>`,
              )
              .join('\n            ')}
          </div>`
              : ''
          }
        </div>

        <div class="dp__summary">
          <dl class="dp__specs">
            ${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('\n            ')}
          </dl>
          ${p.features?.length ? `<p class="dp__feat">${esc(p.features.map((f) => f[0].toUpperCase() + f.slice(1)).join(' · '))}</p>` : ''}
          <section class="dp__packs" aria-labelledby="sp-packs-t">
            <h2 id="sp-packs-t" class="sp-subh">Выберите комплектацию</h2>
            <ul>
              ${orderedPacks
                .map((pk, idx) => {
                  const rate = getPackRate(p, pk)
                  const total = Math.round(p.area_m2 * rate)
                  return `<li><button type="button" class="dp__pack-btn" data-sp-pack="${esc(pk.id)}" data-sp-pack-name="${esc(pk.name)}" data-sp-area="${p.area_m2}" data-sp-total="${total}" aria-pressed="${idx === 0}">
                <span class="dp__pack-l"><span class="dp__pack-dot" aria-hidden="true"></span><span class="dp__pack-meta"><b>${esc(pk.name)}</b><span>${esc(pk.purpose)}${pk.insulation ? ', стены ' + esc(pk.insulation.walls) : ''}</span></span></span>
                <span class="dp__pack-r"><strong>от ${rate.toLocaleString('ru-RU').replace(/\s/g, NB)}${NB}₽/м²</strong></span>
              </button></li>`
                })
                .join('\n              ')}
            </ul>
          </section>
          <div class="dp__buy">
            <div class="dp__buy-price">
              <span class="dp__buy-lbl" data-sp-buy-lbl>${esc(defaultPack?.name || 'Внешний контур')} · ${p.area_m2}${NB}м²</span>
              <strong class="dp__buy-val" data-sp-buy-val>от ${rub(defaultTotal)}</strong>
            </div>
            <div class="dp__buy-actions">
              <a class="btn btn--ink" href="#contact">Получить смету <span class="btn__ic">›</span></a>
              <a class="dp__buy-tel" href="${ORG.telephoneHref}">${ORG.telephoneDisplay}</a>
            </div>
          </div>
        </div>
      </div>
    </section>

    ${
      p.plans.length
        ? `<section class="sec sp-sec" aria-labelledby="sp-plans-t">
      <div class="dp__compare-head">
        <h2 id="sp-plans-t" class="h2 sp-h2">Планировки ${esc(p.short)}</h2>
        <p>Нажмите на планировку, чтобы открыть её в полном размере. Любую планировку можно адаптировать под ваш участок.</p>
      </div>
      <div class="dp__plans-grid">
        ${p.plans
          .map(
            (pl) => `<button type="button" class="dp__plan-card" data-sp-plan="${esc(pl.src)}" data-sp-cap="${esc(`${p.code} · ${pl.label}`)}">
          <span class="dp__plan-img"><img src="${esc(pl.src)}" alt="${esc(`${p.code} — ${pl.label}`)}" loading="lazy" decoding="async" /></span>
          <span class="dp__plan-foot"><b>${esc(pl.label)}</b><span>Увеличить ↗</span></span>
        </button>`,
          )
          .join('\n        ')}
      </div>
    </section>`
        : ''
    }

    <section class="sec sp-sec" aria-labelledby="sp-cmp-t">
      <div class="dp__compare-head">
        <h2 id="sp-cmp-t" class="h2 sp-h2">Что входит в комплектации</h2>
        <p>Ориентировочная стоимость строительства ${esc(p.code)} по комплектациям. Водосточная система — в подарок, гарантия ${ORG.warranty}.</p>
      </div>
      <div class="dp__compare-grid">
        ${orderedPacks
          .map((pk, idx) => {
            const rate = getPackRate(p, pk)
            const total = Math.round(p.area_m2 * rate)
            return `<button type="button" class="dp__cmp-card${idx === 0 ? ' is-on' : ''}" data-sp-cmp="${esc(pk.id)}">
          <div class="dp__cmp-top"><b>${esc(pk.name)}</b><span>от ${rub(total)}</span></div>
          <p class="dp__cmp-desc">${esc(pk.purpose)} (от ${rate.toLocaleString('ru-RU').replace(/\s/g, NB)}${NB}₽/м²)</p>
          <ul class="dp__cmp-list">
            <li><span>Доска</span><strong>${esc(pk.board)}</strong></li>
            <li><span>Утепление стен</span><strong>${esc(pk.insulation ? pk.insulation.walls : 'без утепления')}</strong></li>
            <li><span>Пол и перекрытия</span><strong>${esc(pk.insulation ? pk.insulation.floor : 'без утепления')}</strong></li>
            <li><span>Кровля</span><strong>${esc(pk.roof)}</strong></li>
            <li><span>Фасад</span><strong>${esc(pk.facade.replace(', окрашена на производстве', ''))}</strong></li>
          </ul>
        </button>`
          })
          .join('\n        ')}
      </div>
    </section>

    ${
      similar.length
        ? `<section class="sec sp-sec">
      <div class="pairs__head">
        <div>
          <p class="kicker">Похожие проекты</p>
          <h2 class="h2 sp-h2">Другие проекты рядом по площади</h2>
        </div>
        <a class="pairs__all" href="/proekty/">Весь каталог (${allProjects.length}) →</a>
      </div>
      <div class="cat__grid">
        ${similar.map((x) => renderProjectCard(x)).join('\n        ')}
      </div>
    </section>`
        : ''
    }

${renderLeadSection({
  title: `Рассчитаем стоимость <em>${esc(p.short)}</em>`,
  projectName: `${p.code} (${p.area_m2} м²)`,
  source: `Страница проекта ${p.code}`,
})}
  </main>
${renderFooter()}
${renderLightbox()}
</body>
</html>`

  return (
    renderHead({
      title,
      description,
      path: pagePath,
      ogImage: { path: ogImgPath, width: 1280, height: 960, alt: `${p.word} ${p.code}` },
      cssHref,
      jsHref,
      jsonLd,
    }) + body
  )
}

function buildPackagesPage({ orderedPacks, cssHref, jsHref }) {
  const pagePath = '/komplektacii/'
  const title = 'Комплектации и цены каркасных домов в СПб и ЛО | Дачникофф'
  const description =
    'Три комплектации строительства каркасных домов под ключ в СПб и Ленобласти: Внешний контур от 20 000 ₽/м², Дачный под ключ от 35 000 ₽/м², Тёплый контур от 37 000 ₽/м².'
  const crumbs = [{ name: 'Главная', href: '/' }, { name: 'Комплектации и цены' }]
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      url: absoluteUrl(pagePath),
      name: title,
      description,
      inLanguage: 'ru',
      isPartOf: websiteRef(),
      about: orgRef(),
    },
    buildBreadcrumbNode(crumbs),
  ]

  const body = `
<body class="seo-page">
${renderHeader('/komplektacii/')}
  <main class="sp-main">
    <section class="sec sp-head">
${renderBreadcrumbs(crumbs)}
      <h1 class="h2 sp-h1">Комплектации и цены каркасных домов в СПб и ЛО</h1>
      <p class="sp-lead">Любой проект из каталога строим в трёх степенях готовности по ${ORG.standard} из сухой строганой доски камерной сушки. Цена фиксируется в договоре до старта работ.</p>
    </section>

    <section class="sec sp-sec">
      <div class="dp__compare-grid">
        ${orderedPacks
          .map(
            (pk) => `<article class="dp__cmp-card${pk.id === 'warm' ? ' is-on' : ''}">
          <div class="dp__cmp-top"><h2>${esc(pk.name)}</h2><span>от ${Number(pk.price_from_rub_m2).toLocaleString('ru-RU').replace(/\s/g, NB)}${NB}₽/м²</span></div>
          <p class="dp__cmp-desc">${esc(pk.purpose)}</p>
          <ul class="dp__cmp-list">
            <li><span>Доска</span><strong>${esc(pk.board)}</strong></li>
            <li><span>Утепление стен</span><strong>${esc(pk.insulation ? pk.insulation.walls : 'без утепления')}</strong></li>
            <li><span>Пол и перекрытия</span><strong>${esc(pk.insulation ? pk.insulation.floor : 'без утепления')}</strong></li>
            <li><span>Кровля</span><strong>${esc(pk.roof)}</strong></li>
            <li><span>Фасад</span><strong>${esc(pk.facade)}</strong></li>
          </ul>
        </article>`,
          )
          .join('\n        ')}
      </div>
    </section>

    <section class="sec sp-sec">
      <div class="frame frame--deep steps__frame">
        <div class="steps__head">
          <p class="kicker kicker--light">Как мы строим</p>
          <h2 class="h2 h2--light">От заявки <em>до&nbsp;ключей</em></h2>
        </div>
        <ol class="steps__grid">
          <li><span class="steps__n">01</span><b>Заявка</b><p>Обсуждаем участок, бюджет и пожелания по телефону или на выставке в Шушарах.</p></li>
          <li><span class="steps__n">02</span><b>Проект и смета</b><p>Подбираем проект и комплектацию, фиксируем цену в договоре.</p></li>
          <li><span class="steps__n">03</span><b>Фундамент</b><p>Свайно-винтовой, монолитная плита или лента — под грунт вашего участка.</p></li>
          <li><span class="steps__n">04</span><b>Каркас и кровля</b><p>Доска камерной сушки, утепление по СП 31-105-2002, металлочерепица 0,5 мм.</p></li>
          <li><span class="steps__n">05</span><b>Отделка</b><p>Фасад, окна, внутренняя отделка — по выбранной комплектации.</p></li>
          <li><span class="steps__n">06</span><b>Новоселье</b><p>Сдаём дом и даём официальную гарантию ${ORG.warranty} по договору.</p></li>
        </ol>
      </div>
    </section>

${renderLeadSection({ title: 'Рассчитаем смету <em>по вашей комплектации</em>', source: 'Страница «Комплектации»' })}
  </main>
${renderFooter()}
</body>
</html>`

  return renderHead({ title, description, path: pagePath, cssHref, jsHref, jsonLd }) + body
}

function buildBuiltPage({ projects, store, cssHref, jsHref }) {
  const pagePath = '/postroennye-doma/'
  const title = 'Построенные каркасные дома в СПб и ЛО — фото | СК «Дачникофф»'
  const description =
    'Реальные фотографии каркасных домов, барнхаусов и бань, построенных СК «Дачникофф» в Санкт-Петербурге и Ленинградской области: Белоостров, Дубровка, Луга, КП Малиновка.'
  const crumbs = [{ name: 'Главная', href: '/' }, { name: 'Построенные дома' }]
  const builtProjects = projects.filter((p) => p.built)
  const extra = store.gallery_extra || []

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      url: absoluteUrl(pagePath),
      name: title,
      description,
      inLanguage: 'ru',
      isPartOf: websiteRef(),
      publisher: orgRef(),
    },
    buildBreadcrumbNode(crumbs),
  ]

  const body = `
<body class="seo-page">
${renderHeader('/postroennye-doma/')}
  <main class="sp-main">
    <section class="sec sp-head">
${renderBreadcrumbs(crumbs)}
      <h1 class="h2 sp-h1">Построенные каркасные дома в СПб и Ленобласти</h1>
      <p class="sp-lead">Реальные объекты СК «Дачникофф» в районах Санкт-Петербурга и ЛО — от одноэтажных дач до зимних коттеджей и выставочного барнхауса в Шушарах.</p>
    </section>

    <section class="sec sp-sec">
      <div class="pairs__list">
        ${builtProjects
          .map(
            (p, i) => `<article class="pair">
          <div class="pair__code">${String(i + 1).padStart(2, '0')}<br />${esc(p.code)}</div>
          <div class="pair__info">
            <span class="pair__area">${p.area_m2}${NB}м²</span>
            <span class="pair__specs">${specsText(p)}${p.features?.length ? ' · ' + esc(p.features.join(' · ')) : ''}</span>
            <span class="pair__price">от ${rub(p.priceMin)}</span>
            <a class="pair__link" href="/proekty/${esc(p.slug)}/">Смотреть проект ${esc(p.short)} →</a>
          </div>
          <div class="pair__photos">
            <a href="/proekty/${esc(p.slug)}/" aria-label="Проект ${esc(p.code)}">
              ${picHtml(p.bg, `Проект ${p.code}`, { thumb: true })}
              <span class="pair__tag">Проект</span>
            </a>
            <figure class="sp-gal-fig" data-sp-gal="${esc(webpOf(p.builtPhoto, false) || p.builtPhoto)}" data-sp-cap="${esc(`${p.code} — ${p.built.place}`)}">
              ${picHtml(p.builtPhoto, `Построенный дом ${p.code}, ${p.built.place}`, { thumb: true })}
              <span class="pair__tag pair__tag--built">Построено · ${esc(p.built.place)}</span>
            </figure>
          </div>
        </article>`,
          )
          .join('\n        ')}
      </div>
    </section>

    <section class="sec sp-sec">
      <h2 class="h2 sp-h2">Фотографии со строек по районам ЛО</h2>
      <div class="sp-gal-grid">
        ${[
          ...builtProjects.flatMap((p) => p.built.photos.map((src) => ({ src, cap: `${p.code} · ${p.built.place}` }))),
          ...extra.flatMap((g) => (g.photos || []).map((src) => ({ src, cap: `${g.title} · ${g.place}` }))),
        ]
          .map(
            (ph) => `<figure class="sp-gal-card" data-sp-gal="${esc(webpOf(ph.src, false) || ph.src)}" data-sp-cap="${esc(ph.cap)}">
          ${picHtml(ph.src, ph.cap, { thumb: true })}
          <figcaption>${esc(ph.cap)}</figcaption>
        </figure>`,
          )
          .join('\n        ')}
      </div>
    </section>

${renderLeadSection({ title: 'Хотите построить <em>такой же дом</em>?', source: 'Страница «Построенные дома»' })}
  </main>
${renderFooter()}
${renderLightbox()}
</body>
</html>`

  return renderHead({ title, description, path: pagePath, cssHref, jsHref, jsonLd }) + body
}

function buildContactsPage({ cssHref, jsHref }) {
  const pagePath = '/kontakty/'
  const title = 'Контакты СК «Дачникофф» — выставка домов в Шушарах, СПб'
  const description =
    'Контакты строительной компании «Дачникофф» в Санкт-Петербурге: телефон +7 (812) 978-10-10, выставка домов «Экспо-парк Суосаари» в п. Шушары, режим работы ежедневно 9:00–19:00.'
  const crumbs = [{ name: 'Главная', href: '/' }, { name: 'Контакты' }]
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'ContactPage',
      url: absoluteUrl(pagePath),
      name: title,
      description,
      inLanguage: 'ru',
      isPartOf: websiteRef(),
      about: orgRef(),
    },
    buildOrgNode('LocalBusiness'),
    buildBreadcrumbNode(crumbs),
  ]

  const body = `
<body class="seo-page">
${renderHeader('/kontakty/')}
  <main class="sp-main">
    <section class="sec sp-head">
${renderBreadcrumbs(crumbs)}
      <h1 class="h2 sp-h1">Контакты строительной компании «Дачникофф»</h1>
      <p class="sp-lead">Работаем в Санкт-Петербурге и Ленинградской области с ${ORG.foundingDate} года. Приезжайте посмотреть выставочный барнхаус КД-81 и обсудить ваш проект вживую.</p>
    </section>

    <section class="sec sp-sec">
      <div class="sp-contacts-grid">
        <div class="stat"><span>Телефон</span><b><a href="${ORG.telephoneHref}">${ORG.telephoneDisplay}</a></b></div>
        <div class="stat"><span>Режим работы</span><b>9:00–19:00</b><p class="sp-note">Ежедневно, без выходных</p></div>
        <div class="stat"><span>Выставка домов</span><p class="sp-addr">${esc(ORG.address.display)}</p></div>
        <div class="stat stat--moss"><span>Сообщество ВК</span><b><a href="${ORG.vkUrl}" target="_blank" rel="noopener">vk.com ↗</a></b><p class="sp-note">Свежие фото и отчёты со строек</p></div>
      </div>
    </section>

${renderLeadSection({ title: 'Запишитесь на <em>консультацию</em>', source: 'Страница «Контакты»' })}
  </main>
${renderFooter()}
</body>
</html>`

  return renderHead({ title, description, path: pagePath, cssHref, jsHref, jsonLd }) + body
}

function buildNotFoundPage({ cssHref, jsHref }) {
  const title = 'Страница не найдена (404) | СК «Дачникофф»'
  const description = 'Запрошенная страница не найдена. Перейдите в каталог проектов каркасных домов СК «Дачникофф».'
  const body = `
<body class="seo-page">
${renderHeader('')}
  <main class="sp-main">
    <section class="sec sp-head">
      <p class="kicker">Ошибка 404</p>
      <h1 class="h2 sp-h1">Такой страницы нет</h1>
      <p class="sp-lead">Возможно, ссылка устарела. Все актуальные проекты каркасных домов и бань — в нашем каталоге.</p>
      <div class="sp-404-acts">
        <a class="btn btn--ink" href="/">На главную <span class="btn__ic">›</span></a>
        <a class="chip" href="/proekty/">Все проекты</a>
        <a class="chip" href="/kontakty/">Контакты</a>
      </div>
    </section>
  </main>
${renderFooter()}
</body>
</html>`

  return renderHead({ title, description, path: '/404.html', noindex: true, cssHref, jsHref }) + body
}

/* ---------- Пререндер главной dist/index.html ---------- */
function prerenderHome(distDir, store, projects, orderedPacks) {
  const indexPath = path.join(distDir, 'index.html')
  let html = fs.readFileSync(indexPath, 'utf8')
  const faqItems = (store.faq || []).filter((x) => x?.q && x?.a)
  const homeTitle = 'Построить каркасный дом в СПб и ЛО — цены | СК «Дачникофф»'
  const homeDesc =
    'Построить каркасный дом или баню под ключ в Санкт-Петербурге и Ленобласти с 2007 года по СП 31-105-2002. 18 типовых проектов, барнхаусы, цены от 20 000 ₽/м², гарантия 3 года.'

  const homeLd = [buildOrgNode('HomeAndConstructionBusiness'), buildWebSiteNode(), ...(faqItems.length ? [buildFaqNode(faqItems)] : [])]
  const headSeoBlock = `  <title>${esc(homeTitle)}</title>
  <meta name="description" content="${esc(homeDesc)}" />
  <meta name="theme-color" content="#262E22" />
  <link rel="canonical" href="${esc(absoluteUrl('/'))}" />
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="ru_RU" />
  <meta property="og:site_name" content="${esc(SITE_NAME)}" />
  <meta property="og:title" content="${esc(homeTitle)}" />
  <meta property="og:description" content="${esc(homeDesc)}" />
  <meta property="og:url" content="${esc(absoluteUrl('/'))}" />
  <meta property="og:image" content="${esc(absoluteUrl(OG_DEFAULT_IMAGE.path))}" />
  <meta property="og:image:width" content="${OG_DEFAULT_IMAGE.width}" />
  <meta property="og:image:height" content="${OG_DEFAULT_IMAGE.height}" />
  <meta property="og:image:alt" content="${esc(OG_DEFAULT_IMAGE.alt)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="icon" type="image/png" sizes="192x192" href="${SITE_ICON_PNG}" />
  <link rel="icon" type="image/svg+xml" href="${SITE_ICON_SVG}" />
  <link rel="apple-touch-icon" href="${SITE_ICON_PNG}" />
${homeLd.map((n) => `  <script type="application/ld+json">${serializeJsonLd(n)}</script>`).join('\n')}`

  // Заменяем SEO-блок в <head> по маркерам
  html = html.replace(/<!-- SEO_HEAD_START -->[\s\S]*?<!-- SEO_HEAD_END -->/, headSeoBlock)

  // Пререндерим статический HTML в контейнеры главной (чтобы бот видел все проекты, цены и ссылки без JS!)
  const pairsHtml = projects
    .filter((p) => p.show_in_built && p.built)
    .map(
      (p, i) => `<article class="pair">
    <div class="pair__code">${String(i + 1).padStart(2, '0')}<br />${esc(p.code)}</div>
    <div class="pair__info">
      <span class="pair__area">${p.area_m2}${NB}м²</span>
      <span class="pair__specs">${specsText(p)}${p.features?.length ? ' · ' + esc(p.features.join(' · ')) : ''}</span>
      <span class="pair__price">от ${rub(p.priceMin)}</span>
      <a class="pair__link" href="/proekty/${esc(p.slug)}/" data-slug="${esc(p.slug)}">Смотреть проект →</a>
    </div>
    <div class="pair__photos">
      <a href="/proekty/${esc(p.slug)}/" data-slug="${esc(p.slug)}" aria-label="Проект ${esc(p.code)}">
        ${picHtml(p.bg, `Проект ${p.code}`, { thumb: true })}
        <span class="pair__tag">Проект</span>
      </a>
      <a href="/proekty/${esc(p.slug)}/" data-slug="${esc(p.slug)}" data-view="built" aria-label="Построенный дом ${esc(p.code)}, ${esc(p.built.place)}">
        ${picHtml(p.builtPhoto, `Построенный дом ${p.code}, ${p.built.place}`, { thumb: true })}
        <span class="pair__tag pair__tag--built">Построено · ${esc(p.built.place)}</span>
      </a>
    </div>
  </article>`,
    )
    .join('')

  const gridHtml = projects.map((p) => renderProjectCard(p, { homeAttr: true })).join('')

  const packsHtml = orderedPacks
    .map(
      (pk, i) => `<a href="/komplektacii/" class="pack${pk.id === 'warm' ? ' pack--deep' : ''}">
    <span class="pack__num">0${i + 1}${pk.alias ? ' · ' + esc(pk.alias) : ''}</span>
    <h3 class="pack__name">${esc(pk.name)}</h3>
    <p class="pack__text">${esc(pk.purpose)}</p>
    <ul>
      <li><span>Утепление стен</span>${esc(pk.insulation ? pk.insulation.walls : 'без утепления')}</li>
      <li><span>Кровля</span>${esc(pk.roof)}</li>
      <li><span>Фасад</span>${esc(pk.facade.replace(', окрашена на производстве', ''))}</li>
    </ul>
    <div class="pack__price"><div><small>от, за м²</small><b>${Number(pk.price_from_rub_m2).toLocaleString('ru-RU').replace(/\s/g, NB)}${NB}₽</b></div><span class="arrow">›</span></div>
  </a>`,
    )
    .join('')

  html = html.replace('<div class="pairs__list" data-pairs></div>', `<div class="pairs__list" data-pairs>${pairsHtml}</div>`)
  html = html.replace('<div class="cat__grid" data-grid></div>', `<div class="cat__grid" data-grid>${gridHtml}</div>`)
  html = html.replace('<div class="packs__grid" data-packs></div>', `<div class="packs__grid" data-packs>${packsHtml}</div>`)

  fs.writeFileSync(indexPath, html, 'utf8')
}

/* ---------- Авто-генерация robots.txt и sitemap.xml по dist/ ---------- */
function walkHtml(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkHtml(full))
    else if (entry.name === 'index.html') out.push(full)
  }
  return out.sort()
}

function writeRobotsAndSitemap(distDir) {
  const policy = process.env.ROBOTS_POLICY === 'noindex' ? 'noindex' : 'index'
  const robotsTxt =
    policy === 'noindex'
      ? 'User-agent: *\nDisallow: /\n'
      : [
          'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/',
          `Clean-param: ${CLEAN_PARAMS.join('&')}`,
          `Sitemap: ${absoluteUrl('/sitemap.xml')}`,
        ].join('\n\n') + '\n'
  fs.writeFileSync(path.join(distDir, 'robots.txt'), robotsTxt, 'utf8')

  const today = new Date().toISOString().slice(0, 10)
  const urls = []
  for (const file of walkHtml(distDir)) {
    const html = fs.readFileSync(file, 'utf8')
    if (/<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html)) continue
    const m = /<link\s+rel="canonical"\s+href="([^"]+)"/i.exec(html)
    if (!m) continue
    urls.push(m[1])
  }
  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((loc) => `  <url><loc>${esc(loc)}</loc><lastmod>${today}</lastmod></url>`).join('\n') +
    `\n</urlset>\n`
  fs.writeFileSync(path.join(distDir, 'sitemap.xml'), xml, 'utf8')
  return urls.length
}

function writePage(distDir, relPath, html) {
  const target = path.join(distDir, relPath)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, html, 'utf8')
}

export function generateSeoDist(distDir, storePath) {
  const store = JSON.parse(fs.readFileSync(storePath, 'utf8'))
  const { projects, orderedPacks } = enrichProjects(store)

  // Находим собранные Vite-ассеты (общий style-*.css и лёгкий page-*.js)
  const assetsDir = path.join(distDir, 'assets')
  const assetFiles = fs.readdirSync(assetsDir)
  const cssFile =
    assetFiles.find((f) => /^style-.*\.css$/.test(f)) ||
    assetFiles.find((f) => /^page-.*\.css$/.test(f)) ||
    assetFiles.find((f) => /^main-.*\.css$/.test(f))
  const pageJsFile = assetFiles.find((f) => /^page-.*\.js$/.test(f))
  if (!cssFile || !pageJsFile) {
    throw new Error(`SEO prerender: missing compiled assets (css=${cssFile}, pageJs=${pageJsFile})`)
  }
  const cssHref = `/assets/${cssFile}`
  const jsHref = `/assets/${pageJsFile}`

  // 1. Главная
  prerenderHome(distDir, store, projects, orderedPacks)

  // 2. Общий каталог и 5 посадочных категорий
  writePage(distDir, 'proekty/index.html', buildCatalogPage({ projects, orderedPacks, cssHref, jsHref }))
  for (const category of CATEGORIES) {
    writePage(distDir, `proekty/${category.slug}/index.html`, buildCatalogPage({ projects, orderedPacks, cssHref, jsHref, category }))
  }

  // 3. Отдельные ЧПУ-страницы всех проектов
  for (const p of projects) {
    writePage(distDir, `proekty/${p.slug}/index.html`, buildProjectPage({ p, allProjects: projects, orderedPacks, cssHref, jsHref }))
  }

  // 4. Коммерческие страницы и 404
  writePage(distDir, 'komplektacii/index.html', buildPackagesPage({ orderedPacks, cssHref, jsHref }))
  writePage(distDir, 'postroennye-doma/index.html', buildBuiltPage({ projects, store, cssHref, jsHref }))
  writePage(distDir, 'kontakty/index.html', buildContactsPage({ cssHref, jsHref }))
  writePage(distDir, '404.html', buildNotFoundPage({ cssHref, jsHref }))

  // Удаляем служебную точку входа Vite _page-entry.html из dist, если создалась
  const entryTmp = path.join(distDir, '_page-entry.html')
  if (fs.existsSync(entryTmp)) fs.unlinkSync(entryTmp)

  // 5. robots.txt и sitemap.xml по факту сборки dist/
  const count = writeRobotsAndSitemap(distDir)
  console.log(`[seo-prerender] Generated ${count} indexable pages + 404.html + robots.txt + sitemap.xml (origin=${SITE_URL})`)
}
