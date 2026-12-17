import './style.css'
import 'lenis/dist/lenis.css'
import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Flip } from 'gsap/Flip'

import defaultStore from './data/store.json'

gsap.registerPlugin(ScrollTrigger, Flip)

const $ = (s, r = document) => r.querySelector(s)
const $$ = (s, r = document) => [...r.querySelectorAll(s)]
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const isDesktopFine = matchMedia('(hover: hover) and (pointer: fine)').matches
const NB = ' '
const rub = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/\s/g, NB) + NB + '₽'
const imgPath = (p) => (!p ? '' : p.startsWith('/') || p.startsWith('http') || p.startsWith('data:') ? p : p.replace(/^assets\//, '/img/'))
const OPT_IMG_RE = /^\/img\/(photos|renders)\/([^/?#]+)\.(jpe?g|png)(\?.*)?$/i
const webpOf = (url, thumb = false) => {
  const m = OPT_IMG_RE.exec(url || '')
  return m ? `/img/opt/${thumb ? 'thumbs/' : ''}${m[1]}/${m[2]}.webp` : null
}
const picHtml = (url, alt, { thumb = false, lazy = true, attrs = '' } = {}) => {
  const wp = webpOf(url, thumb)
  const load = lazy ? ' loading="lazy"' : ''
  const imgTag = `<img src="${url}" alt="${alt}"${load} decoding="async"${attrs ? ' ' + attrs : ''} />`
  return wp ? `<picture><source type="image/webp" srcset="${wp}" />${imgTag}</picture>` : imgTag
}
const EASE = 'expo.out'

/* ---------- Загрузка данных из /api/data (или встроенный store.json) ---------- */
async function loadStore() {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 1500)
    const r = await fetch('/api/data', { cache: 'no-store', signal: ctrl.signal })
    clearTimeout(t)
    if (r.ok) return await r.json()
  } catch (e) {}
  try {
    const saved = localStorage.getItem('dff_store_v2')
    if (saved) return JSON.parse(saved)
  } catch (e) {}
  return defaultStore
}
const store = await loadStore()
const packages = store.packages || defaultStore.packages
const rawProjects = (store.projects || defaultStore.projects).filter((p) => p.is_visible !== false)

/* ---------- Данные ---------- */
const getPackRate = (p, pk) => (p?.custom_tariffs && Number(p.tariffs?.[pk.id]) > 0 ? Number(p.tariffs[pk.id]) : Number(pk.price_from_rub_m2 || 0))
const getMinPrice = (p) => {
  const rates = packages.map((pk) => getPackRate(p, pk)).filter((r) => r > 0)
  const minRate = rates.length ? Math.min(...rates) : 0
  return Math.round((Number(p.area_m2) || 0) * minRate)
}

const items = rawProjects.map((p) => {
  const photos = (p.photos?.length ? p.photos : [p.render]).filter(Boolean).map(imgPath)
  const bg = imgPath(p.render || photos[0] || '')
  const builtPhotos = (p.built_house?.photos || []).filter(Boolean).map(imgPath)
  const b = p.built_house && builtPhotos.length ? { place: p.built_house.place || 'Построен', photos: builtPhotos } : null
  const plans = (p.plans || []).filter((pl) => pl?.src).map((pl) => ({ src: imgPath(pl.src), label: pl.label || 'План дома' }))
  return {
    ...p,
    price_from_rub: getMinPrice(p),
    short: p.code.replace('ДФФ ', '').replace(/\s.*$/, '').replace('-', '‑'),
    word: p.slug.includes('barn') || /барн/i.test(p.code) ? 'Барнхаус' : p.type === 'banya' ? 'Баня' : 'Дом',
    cut: imgPath(p.cut || bg),
    bg,
    photos,
    plans,
    built: b,
    builtPhoto: b ? b.photos[0] : null,
  }
})
const bySlug = Object.fromEntries(items.map((p) => [p.slug, p]))
const specs = (p) => `${p.type === 'banya' ? 'Баня' : p.floors + NB + (p.floors === 1 ? 'этаж' : 'этажа')} · ${p.size}`

const projCountEl = $('[data-proj-count]')
if (projCountEl) {
  projCountEl.dataset.count = String(items.length)
  projCountEl.textContent = String(items.length)
}
const pairsAllEl = $('[data-pairs-all]')
if (pairsAllEl) pairsAllEl.textContent = `Все ${items.length} проектов →`

/* ---------- Плавная прокрутка (только десктоп с мышью — на тач-экранах нативный скролл плавнее) ---------- */
let lenis = null
if (!reduce && isDesktopFine) {
  lenis = new Lenis({ lerp: 0.12 })
  lenis.on('scroll', ScrollTrigger.update)
  gsap.ticker.add((t) => lenis.raf(t * 1000))
}
const hdr = $('[data-hdr]')
const nav = $('[data-nav]')
const burger = $('[data-burger]')
function scrollToTarget(target) {
  const off = target === 0 ? 0 : -hdr.offsetHeight
  if (lenis) lenis.scrollTo(target, { offset: off, duration: 1.5, easing: (t) => 1 - Math.pow(1 - t, 4) })
  else if (target === 0) window.scrollTo(0, 0)
  else window.scrollTo(0, target.getBoundingClientRect().top + scrollY + off)
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]')
  if (!a) return
  const id = a.getAttribute('href')
  if (id === '#contact') {
    e.preventDefault()
    closeMenu()
    openDrawer(a.closest('[data-slug]')?.dataset.slug || null, a.dataset.view || null)
    return
  }
  if (id === '#privacy') {
    e.preventDefault()
    closeMenu()
    openPolicy()
    return
  }
  const t = id === '#top' || id === '#' ? 0 : $(id)
  if (t === null) return
  e.preventDefault()
  closeMenu()
  if (drawer.open) closeDrawer(true)
  scrollToTarget(t)
})
function closeMenu() { nav.classList.remove('is-open'); burger.setAttribute('aria-expanded', 'false') }
burger.addEventListener('click', () => {
  const open = !nav.classList.contains('is-open')
  nav.classList.toggle('is-open', open)
  burger.setAttribute('aria-expanded', String(open))
})

/* ---------- Первый экран (динамически из store.json) ---------- */
const defaultHeroPosById = Object.fromEntries((defaultStore.extra_hero || []).map((h) => [h.id, h]))
const defaultHeroPosBySlug = Object.fromEntries((defaultStore.projects || []).map((p) => [p.slug, p]))
const heroProjectSlides = items
  .filter((p) => p.show_in_hero)
  .sort((a, b) => (a.hero_order || 99) - (b.hero_order || 99))
  .map((p) => {
    const def = defaultHeroPosBySlug[p.slug]
    return {
      slug: p.slug,
      img: imgPath(p.hero_photo || p.builtPhoto || p.bg),
      pos: p.hero_pos || def?.hero_pos || '50% 50%',
      posMobile: p.hero_pos_mobile || def?.hero_pos_mobile || p.hero_pos || def?.hero_pos || '50% 48%',
      title: p.hero_title || `${p.word} ${p.short}`,
      meta: `${p.code} · ${p.area_m2}${NB}м² · от ${rub(p.price_from_rub)}`,
      place: p.hero_tab || p.built?.place || p.short,
      href: '#contact',
      cta: 'Смотреть проект',
    }
  })
const HERO_SLIDES = [
  ...(store.extra_hero || []).map((h) => {
    const def = defaultHeroPosById[h.id]
    return {
      ...h,
      pos: h.hero_pos || def?.hero_pos || '50% 50%',
      posMobile: h.hero_pos_mobile || def?.hero_pos_mobile || h.hero_pos || def?.hero_pos || '50% 48%',
    }
  }),
  ...heroProjectSlides,
]
if (!HERO_SLIDES.length && items[0]) {
  const p = items[0]
  HERO_SLIDES.push({
    slug: p.slug,
    img: p.builtPhoto || p.bg,
    pos: '50% 50%',
    posMobile: '50% 48%',
    title: `${p.word} ${p.short}`,
    meta: `${p.code} · ${p.area_m2}${NB}м² · от ${rub(p.price_from_rub)}`,
    place: p.short,
    href: '#contact',
    cta: 'Смотреть проект',
  })
}

const heroSec = $('[data-hero]')
const heroSlidesWrap = $('[data-hero-slides]')
const heroTabsWrap = $('[data-hero-tabs]')
const heroCue = $('[data-hero-cue]')

heroSlidesWrap.innerHTML = HERO_SLIDES.map((s, k) => {
  const tag = k === 0 ? 'h1' : 'p'
  const posStyle = `--pos-d:${s.pos || '50% 50%'};--pos-m:${s.posMobile || s.pos || '50% 48%'}`
  const wp = webpOf(s.img, false)
  const mediaHtml = k === 0
    ? (wp
      ? `<picture><source type="image/webp" srcset="${wp}" /><img src="${s.img}" fetchpriority="high" alt="${s.title} — каркасный дом под ключ" style="${posStyle}" decoding="async" /></picture>`
      : `<img src="${s.img}" fetchpriority="high" alt="${s.title} — каркасный дом под ключ" style="${posStyle}" decoding="async" />`)
    : (wp
      ? `<picture><source type="image/webp" data-srcset="${wp}" /><img data-src="${s.img}" alt="${s.title} — каркасный дом под ключ" style="${posStyle}" decoding="async" /></picture>`
      : `<img data-src="${s.img}" alt="${s.title} — каркасный дом под ключ" style="${posStyle}" decoding="async" />`)
  return `
  <div class="sl${k === 0 ? ' is-init' : ''}" data-kb="0" aria-hidden="${k !== 0}" aria-roledescription="слайд" aria-label="${k + 1} из ${HERO_SLIDES.length}">
    <div class="ph">${mediaHtml}</div>
    <div class="hero__shade" aria-hidden="true"></div>
    <div class="hero__fg">
      <${tag} class="hero__title">
        <span class="sr">${s.title}</span>
        ${s.title.split(/\s+/).map((w, j) => `<span class="ttl" aria-hidden="true"><span style="animation-delay:${(0.28 + j * 0.07).toFixed(2)}s">${w}</span></span>`).join('')}
      </${tag}>
      <div class="meta">
        <span>${s.meta}</span>
        <a class="btn btn--light" href="${s.href}"${s.slug ? ` data-slug="${s.slug}"` : ''}>${s.cta}</a>
      </div>
    </div>
  </div>`
}).join('')

heroTabsWrap.style.gridTemplateColumns = `repeat(${HERO_SLIDES.length}, minmax(0, 1fr)) auto`
heroTabsWrap.innerHTML = HERO_SLIDES.map((s, k) => `
  <button type="button" class="tab${k === 0 ? ' act' : ''}" data-hero-tab="${k}" aria-label="Показать дом: ${s.place}"${k === 0 ? ' aria-current="true"' : ''}>
    <span class="tab__bar"><span class="fill${k === 0 ? (reduce ? ' done' : ' run') : ''}"></span></span>
    <span class="tab__meta"><span>${String(k + 1).padStart(2, '0')}</span><span class="tab__place">${s.place}</span></span>
  </button>`).join('') + `
  <div class="hero__arrows">
    <button type="button" data-prev aria-label="Предыдущий дом">‹</button>
    <button type="button" data-next aria-label="Следующий дом">›</button>
  </div>`

const heroEls = [...heroSlidesWrap.children]
const heroTabEls = $$('[data-hero-tab]', heroTabsWrap)
const kbGen = HERO_SLIDES.map(() => 0)
let cur = 0
let prevIdx = -1
let autoT = null
let heroVisible = true
let heroLocked = false
let heroLockT = null
let heroQueued = null

// Подгружаем слайды Hero по требованию (только текущий и следующий — без 6 текстур в GPU на старте)
function ensureHeroSlide(idx) {
  const sl = heroEls[(idx + HERO_SLIDES.length) % HERO_SLIDES.length]
  if (!sl || sl.dataset.loaded) return
  sl.dataset.loaded = '1'
  const srcEl = sl.querySelector('source[data-srcset]')
  if (srcEl) {
    srcEl.srcset = srcEl.dataset.srcset
    srcEl.removeAttribute('data-srcset')
  }
  const im = sl.querySelector('img[data-src]')
  if (im) {
    im.src = im.dataset.src
    im.removeAttribute('data-src')
    if (im.decode) im.decode().catch(() => {})
  }
}
if (heroEls[0]) heroEls[0].dataset.loaded = '1'
if (HERO_SLIDES.length > 1) setTimeout(() => ensureHeroSlide(1), 1500)

function syncHeroTabs() {
  heroTabEls.forEach((t, k) => {
    const active = k === cur
    t.classList.toggle('act', active)
    if (active) t.setAttribute('aria-current', 'true')
    else t.removeAttribute('aria-current')
    const bar = t.querySelector('.tab__bar')
    const oldFill = bar.firstElementChild
    const fill = document.createElement('span')
    fill.className = 'fill' + (active ? (reduce ? ' done' : ' run') : k < cur ? ' done' : '')
    oldFill.replaceWith(fill)
  })
}

function go(n, dir = 1) {
  if (heroLocked && !reduce) {
    heroQueued = { n, dir }
    return
  }
  const next = (n + HERO_SLIDES.length) % HERO_SLIDES.length
  if (next === cur) return
  ensureHeroSlide(next)
  ensureHeroSlide(next + 1)
  const oldIdx = cur
  cur = next
  if (prevIdx >= 0 && prevIdx !== oldIdx && prevIdx !== next) {
    heroEls[prevIdx].classList.remove('prev', 'on', 'is-init')
  }
  const ob = heroEls[oldIdx]
  const nb = heroEls[next]
  ob.classList.remove('on', 'is-init')
  ob.classList.add('prev')
  ob.setAttribute('aria-hidden', 'true')
  kbGen[next] += 1
  nb.classList.remove('on', 'prev', 'is-init')
  nb.dataset.kb = String(kbGen[next] % 2)
  if (dir < 0) nb.dataset.dir = 'back'
  else delete nb.dataset.dir
  nb.setAttribute('aria-hidden', 'false')
  requestAnimationFrame(() => {
    nb.classList.add(reduce ? 'is-init' : 'on')
  })
  prevIdx = oldIdx
  syncHeroTabs()
  restartAuto()

  if (!reduce) {
    heroLocked = true
    clearTimeout(heroLockT)
    heroLockT = setTimeout(() => {
      heroLocked = false
      if (heroQueued) {
        const q = heroQueued
        heroQueued = null
        go(q.n, q.dir)
      }
    }, 820)
  }
}

function restartAuto() {
  clearTimeout(autoT)
  if (!reduce && heroVisible && !document.querySelector('[data-drawer]')?.open) {
    autoT = setTimeout(() => go(cur + 1, 1), 7000)
  }
}
function stopAuto() { clearTimeout(autoT) }

$('[data-next]', heroTabsWrap).addEventListener('click', () => go(cur + 1, 1))
$('[data-prev]', heroTabsWrap).addEventListener('click', () => go(cur - 1, -1))
heroTabEls.forEach((b, k) => b.addEventListener('click', () => go(k, k < cur ? -1 : 1)))

addEventListener('keydown', (e) => {
  if (!heroVisible || drawer.open || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return
  if (e.key === 'ArrowRight') go(cur + 1, 1)
  if (e.key === 'ArrowLeft') go(cur - 1, -1)
})
let sx = null
let sy = null
let heroZone = 0
const heroCursor = $('[data-hero-cursor]')
const heroCursorSpan = heroCursor?.querySelector('span')

function getHeroZone(e) {
  if (e.target.closest('a,button,.hero__tabs,.hero__cue')) return 0
  const r = heroSec.getBoundingClientRect()
  const rel = (e.clientX - r.left) / r.width
  if (rel < 1 / 3) return -1
  if (rel > 2 / 3) return 1
  return 0
}
function clearHeroCursor() {
  heroZone = 0
  heroSec.classList.remove('is-zone')
}

heroSec.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return
  if (e.target.closest('a,button,.hero__tabs,.hero__cue')) return
  sx = e.clientX
  sy = e.clientY
})
heroSec.addEventListener('pointerup', (e) => {
  if (sx === null) return
  const dx = e.clientX - sx
  const dy = e.clientY - sy
  sx = null
  sy = null
  if (Math.abs(dx) > 50) {
    go(cur + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1)
    return
  }
  if (Math.hypot(dx, dy) < 10) {
    const z = getHeroZone(e)
    if (z !== 0) go(cur + z, z)
  }
})
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  heroSec.addEventListener('mousemove', (e) => {
    const r = heroSec.getBoundingClientRect()
    if (!reduce) {
      heroSec.style.setProperty('--mx', ((e.clientX - r.left) / r.width - 0.5).toFixed(4))
      heroSec.style.setProperty('--my', ((e.clientY - r.top) / r.height - 0.5).toFixed(4))
    }
    const z = getHeroZone(e)
    heroZone = z
    if (z !== 0 && heroCursor) {
      heroCursor.style.transform = `translate3d(${(e.clientX - r.left).toFixed(1)}px, ${(e.clientY - r.top).toFixed(1)}px, 0)`
      if (heroCursorSpan) heroCursorSpan.textContent = z < 0 ? '←' : '→'
      heroSec.classList.add('is-zone')
    } else {
      heroSec.classList.remove('is-zone')
    }
  })
  heroSec.addEventListener('mouseleave', () => {
    heroSec.style.setProperty('--mx', '0')
    heroSec.style.setProperty('--my', '0')
    clearHeroCursor()
  })
}
function syncHeroPlayState() {
  const paused = !heroVisible || document.hidden
  heroSec.classList.toggle('is-paused', paused)
  if (paused) stopAuto()
  else restartAuto()
}
document.addEventListener('visibilitychange', syncHeroPlayState)
ScrollTrigger.create({
  trigger: '.hero', start: 'top top', end: 'bottom top',
  onToggle: (s) => { heroVisible = s.isActive; syncHeroPlayState() },
})
if (!reduce && isDesktopFine) {
  gsap.to(heroSlidesWrap, {
    y: () => heroSec.offsetHeight * 0.22, opacity: 0.45, ease: 'none',
    scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
  })
  if (heroCue) {
    gsap.to(heroCue, { opacity: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: '+=200', scrub: true } })
  }
}

/* ---------- Шапка (нативный scrollY — не сбивается при ScrollTrigger.refresh) ---------- */
let lastY = window.scrollY || 0
function syncHeader() {
  if (document.documentElement.classList.contains('project-open')) return
  const y = window.scrollY || 0
  hdr.classList.toggle('is-solid', y > 24)
  if (y > lastY + 4 && y > 120 && !nav.classList.contains('is-open')) hdr.classList.add('is-hidden')
  else if (y < lastY - 4 || y <= 24) hdr.classList.remove('is-hidden')
  lastY = y
}
addEventListener('scroll', syncHeader, { passive: true })
syncHeader()

/* ---------- Каталог ---------- */
const grid = $('[data-grid]')
grid.innerHTML = [...items].sort((a, b) => a.sort_order - b.sort_order).map((p) => `
  <a class="card" href="#contact" data-slug="${p.slug}" data-order="${p.sort_order}" data-price="${p.price_from_rub}" data-area="${p.area_m2}">
    <div class="card__stage">
      ${p.built ? '<span class="card__badge card__badge--built">Построен</span>' : `<span class="card__badge">${p.word}</span>`}
      ${picHtml(p.bg, `${p.word} ${p.short}`, { thumb: true })}
    </div>
    <div class="card__body">
      <div><h3 class="card__code">${p.short}</h3><span class="card__specs">${p.area_m2}${NB}м² · ${specs(p)}</span></div>
      <div class="card__price"><small>от</small>${rub(p.price_from_rub)}</div>
    </div>
  </a>`).join('')
const cards = $$('.card', grid)
const FILTERS = {
  all: () => true,
  built: (p) => Boolean(p.built),
  one: (p) => p.floors === 1 && p.type !== 'banya',
  two: (p) => p.floors === 2,
  small: (p) => p.area_m2 <= 80 && p.type !== 'banya',
  bath: (p) => p.type === 'banya',
}
const SORTS = {
  order: (a, b) => a.sort_order - b.sort_order,
  price: (a, b) => a.price_from_rub - b.price_from_rub,
  priceDesc: (a, b) => b.price_from_rub - a.price_from_rub,
  area: (a, b) => a.area_m2 - b.area_m2,
}
const state = { f: 'all', s: 'order' }
let cardBatchTriggers = []
let activeFlip = null
function applyCatalog() {
  // Снимаем входную batch-анимацию карточек, чтобы она не конфликтовала с фильтрами
  if (cardBatchTriggers.length) {
    cardBatchTriggers.forEach((t) => t.kill())
    cardBatchTriggers = []
  }
  // Корректно завершаем предыдущую Flip-анимацию при быстром переключении фильтров
  if (activeFlip) { activeFlip.kill(); activeFlip = null }
  gsap.killTweensOf(cards)
  gsap.set(cards, { clearProps: 'transform,opacity,position,top,left,width,height,zIndex' })

  const st = Flip.getState(cards)
  const list = [...cards].sort((a, b) => SORTS[state.s](bySlug[a.dataset.slug], bySlug[b.dataset.slug]))
  list.forEach((c) => {
    const show = FILTERS[state.f](bySlug[c.dataset.slug])
    c.classList.toggle('is-hidden', !show)
    grid.appendChild(c)
  })
  $('[data-empty]').hidden = list.some((c) => !c.classList.contains('is-hidden'))

  activeFlip = Flip.from(st, {
    duration: reduce ? 0 : 0.55,
    ease: 'power3.out',
    absoluteOnLeave: true,
    simple: true,
    stagger: 0.015,
    onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'power2.out', clearProps: 'transform,opacity' }),
    onLeave: (els) => gsap.to(els, { opacity: 0, scale: 0.96, duration: 0.25, ease: 'power2.in' }),
    onComplete: () => {
      activeFlip = null
      gsap.set(cards.filter((c) => !c.classList.contains('is-hidden')), { clearProps: 'transform,opacity' })
      ScrollTrigger.refresh()
      syncHeader()
    },
  })
  const u = new URL(location.href)
  state.f === 'all' ? u.searchParams.delete('f') : u.searchParams.set('f', state.f)
  state.s === 'order' ? u.searchParams.delete('s') : u.searchParams.set('s', state.s)
  history.replaceState(null, '', u)
}
$$('[data-f]').forEach((b) => b.addEventListener('click', () => {
  state.f = b.dataset.f
  $$('[data-f]').forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', String(x === b)) })
  applyCatalog()
}))
const sortEl = $('[data-sort]')
const sortVal = $('[data-sort-val]')
const syncSortLabel = () => { if (sortVal && sortEl) sortVal.textContent = sortEl.options[sortEl.selectedIndex]?.textContent || '' }
sortEl.addEventListener('change', (e) => { state.s = e.target.value; syncSortLabel(); applyCatalog() })
{
  const q = new URLSearchParams(location.search)
  if (FILTERS[q.get('f')]) { state.f = q.get('f'); $$('[data-f]').forEach((x) => x.classList.toggle('is-on', x.dataset.f === state.f)) }
  if (SORTS[q.get('s')]) { state.s = q.get('s'); sortEl.value = state.s; syncSortLabel() }
  if (state.f !== 'all' || state.s !== 'order') applyCatalog()
}
// Одинаковые коды (КД‑81, КД‑47) различаем по типу или размеру
const dupCodes = new Set(items.map((p) => p.short).filter((c, i, arr) => arr.indexOf(c) !== i))
const optName = (p) => `${p.short.replace('‑', '-')}${p.word === 'Барнхаус' ? ' Барнхаус' : ''} · ${p.area_m2} м²${dupCodes.has(p.short) && p.word !== 'Барнхаус' ? ` · ${p.size}` : ''}`
$('[data-proj]').insertAdjacentHTML('beforeend', '<option>Индивидуальный проект</option>' + [...items].sort((a, b) => a.sort_order - b.sort_order).map((p) => `<option>${optName(p)}</option>`).join(''))

/* ---------- Заявка и полноэкранная карточка проекта ---------- */
const drawer = $('[data-drawer]')
const drawerForm = $('[data-form]').cloneNode(true)
const drawerFormPrice = document.createElement('div')
drawerFormPrice.className = 'form__price'
drawerFormPrice.hidden = true
drawerFormPrice.innerHTML = '<span data-form-price-lbl></span><strong data-form-price-val></strong>'
drawerForm.insertBefore(drawerFormPrice, drawerForm.querySelector('button[type="submit"]'))
const drawerFormGenericSlot = $('[data-drawer-form]')
const drawerFormProjectSlot = $('[data-dp-form-slot]')
drawerFormGenericSlot.appendChild(drawerForm)
const orderedPacks = ['outer', 'turnkey', 'warm'].map((id) => packages.find((pk) => pk.id === id)).filter(Boolean)
const photosOf = (p) => [
  ...p.photos.map((src, i) => ({ src, cap: i === 0 ? 'Визуализация проекта' : `Визуализация ${i + 1}` })),
  ...(p.built ? p.built.photos.map((src) => ({ src, cap: `Построен: ${p.built.place}` })) : []),
]
const DRAWER_GENERIC = 'Рассчитаем <em>ваш</em> дом'

let activeProject = null
let activePack = orderedPacks[0] || packages[0]
let activeMedia = []
let activeMediaIdx = 0

function selectProjectPack(pkId) {
  if (!activeProject) return
  const pk = orderedPacks.find((x) => x.id === pkId) || orderedPacks[0]
  if (!pk) return
  activePack = pk
  const total = activeProject.area_m2 * getPackRate(activeProject, pk)
  const priceText = `от ${rub(total)}`
  $$('[data-pack-id]', drawer).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.packId === pk.id)))
  $$('[data-cmp-pack]', drawer).forEach((c) => c.classList.toggle('is-on', c.dataset.cmpPack === pk.id))
  const barLbl = $('[data-dp-bar-lbl]')
  const barVal = $('[data-dp-bar-val]')
  const buyLbl = $('[data-dp-buy-lbl]')
  const buyVal = $('[data-dp-buy-val]')
  const formPriceLbl = $('[data-form-price-lbl]', drawerForm)
  const formPriceVal = $('[data-form-price-val]', drawerForm)
  if (barLbl) barLbl.innerHTML = `${pk.name}<span class="dp__bar-area"> · ${activeProject.area_m2}${NB}м²</span>`
  if (barVal) barVal.textContent = priceText
  if (buyLbl) buyLbl.textContent = `${pk.name} · ${activeProject.area_m2}${NB}м²`
  if (buyVal) buyVal.textContent = priceText
  if (formPriceLbl) formPriceLbl.textContent = `${pk.name} · ${activeProject.area_m2}${NB}м²`
  if (formPriceVal) formPriceVal.textContent = priceText
  if (drawerForm.comment && (!drawerForm.comment.value || drawerForm.comment.dataset.autoPack === '1')) {
    drawerForm.comment.value = `Комплектация: ${pk.name}`
    drawerForm.comment.dataset.autoPack = '1'
  }
}
drawerForm.comment?.addEventListener('input', () => { delete drawerForm.comment.dataset.autoPack })

const drawerScroll = $('[data-drawer-scroll]')
let lastDrawerY = 0
drawerScroll?.addEventListener('scroll', () => {
  if (!drawer.classList.contains('drawer--full')) return
  const y = drawerScroll.scrollTop
  if (y > lastDrawerY + 4 && y > 60 && !nav.classList.contains('is-open')) hdr.classList.add('is-hidden')
  else if (y < lastDrawerY - 4 || y <= 20) hdr.classList.remove('is-hidden')
  lastDrawerY = y
}, { passive: true })

function scrollToProjectForm() {
  const sec = $('[data-dp-form-sec]')
  sec?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  setTimeout(() => drawerForm.phone?.focus({ preventScroll: true }), reduce ? 0 : 420)
}
$('[data-dp-cta]')?.addEventListener('click', scrollToProjectForm)
$('[data-dp-cta-inline]')?.addEventListener('click', scrollToProjectForm)

const DEFAULT_TITLE = document.title
function syncProjectUrl(p) {
  const u = new URL(location.href)
  if (p) {
    u.searchParams.set('project', p.slug)
    document.title = `${p.word} ${p.code} (${p.area_m2} м²) — проект каркасного дома под ключ | СК «Дачникофф»`
  } else {
    u.searchParams.delete('project')
    document.title = DEFAULT_TITLE
  }
  history.replaceState(null, '', u)
}

function openDrawer(slug, view = null) {
  const p = slug ? bySlug[slug] : null
  const dp = $('[data-dp]')
  const bar = $('[data-dp-bar]')
  activeProject = p
  dp.hidden = !p
  if (bar) bar.hidden = !p
  drawerFormPrice.hidden = !p
  drawer.classList.toggle('drawer--full', Boolean(p))
  if (p) {
    drawerFormProjectSlot.appendChild(drawerForm)
    $('[data-drawer-title]').innerHTML = `<em>${p.word}</em> ${p.short}`
    const media = photosOf(p)
    activeMedia = media
    const img = $('[data-dp-img]'), cap = $('[data-dp-cap]'), thumbs = $('[data-dp-thumbs]')
    const show = (k) => {
      activeMediaIdx = k
      img.src = webpOf(media[k].src, false) || media[k].src
      img.alt = `${p.word} ${p.short}: ${media[k].cap.toLowerCase()}`
      cap.textContent = media[k].cap
      $$('button', thumbs).forEach((t, n) => t.setAttribute('aria-pressed', String(n === k)))
    }
    thumbs.innerHTML = media.length > 1
      ? media.map((m, k) => `<button type="button" aria-label="${m.cap}, фото ${k + 1}">${picHtml(m.src, '', { thumb: true })}</button>`).join('')
      : ''
    $$('button', thumbs).forEach((t, k) => t.addEventListener('click', () => show(k)))
    const firstBuiltIdx = p.photos.length < media.length ? p.photos.length : 0
    show(view === 'built' && firstBuiltIdx > 0 ? firstBuiltIdx : 0)
    const plansSec = $('[data-dp-plans-sec]')
    const plansEl = $('[data-dp-plans]')
    if (plansSec && plansEl) {
      plansSec.hidden = !p.plans?.length
      if (p.plans?.length) {
        plansEl.innerHTML = p.plans.map((pl, idx) => `
          <button type="button" class="dp__plan-card" data-plan-idx="${idx}">
            <span class="dp__plan-img"><img src="${pl.src}" alt="${p.code} — ${pl.label}" loading="lazy" decoding="async" /></span>
            <span class="dp__plan-foot"><b>${pl.label}</b><span>Увеличить ↗</span></span>
          </button>`).join('')
        const planLbList = p.plans.map((pl) => ({ src: pl.src, cap: `${p.code} · ${pl.label}` }))
        $$('[data-plan-idx]', plansEl).forEach((btn) => btn.addEventListener('click', () => openLightbox(planLbList, Number(btn.dataset.planIdx))))
      } else {
        plansEl.innerHTML = ''
      }
    }
    const rows = [
      ['Площадь', `${p.area_m2}${NB}м²`],
      ['Размер', p.size.replace(/\s+м$/, `${NB}м`)],
      p.type === 'banya' ? ['Тип', 'Баня'] : ['Этажность', `${p.floors}${NB}${p.floors === 1 ? 'этаж' : 'этажа'}`],
      p.bedrooms ? ['Спальни', String(p.bedrooms)] : null,
    ].filter(Boolean)
    $('[data-dp-specs]').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')
    const feat = $('[data-dp-feat]')
    feat.textContent = p.features?.length ? p.features.map((f) => f[0].toUpperCase() + f.slice(1)).join(' · ') : ''
    feat.hidden = !p.features?.length
    $('[data-dp-packs]').innerHTML = orderedPacks.map((pk) => {
      const rate = getPackRate(p, pk).toLocaleString('ru-RU').replace(/\s/g, NB)
      return `<li><button type="button" class="dp__pack-btn" data-pack-id="${pk.id}" aria-pressed="false">
        <span class="dp__pack-l"><span class="dp__pack-dot" aria-hidden="true"></span><span class="dp__pack-meta"><b>${pk.name}</b><span>${pk.purpose}${pk.insulation ? ', стены ' + pk.insulation.walls : ''}</span></span></span>
        <span class="dp__pack-r"><strong>от ${rate}${NB}₽/м²</strong></span>
      </button></li>`
    }).join('')
    $('[data-dp-compare]').innerHTML = orderedPacks.map((pk) => {
      const rate = getPackRate(p, pk).toLocaleString('ru-RU').replace(/\s/g, NB)
      return `<button type="button" class="dp__cmp-card" data-cmp-pack="${pk.id}">
        <div class="dp__cmp-top"><b>${pk.name}</b><span>от ${rate}${NB}₽/м²</span></div>
        <p class="dp__cmp-desc">${pk.purpose}</p>
        <ul class="dp__cmp-list">
          <li><span>Доска</span><strong>${pk.board}</strong></li>
          <li><span>Утепление стен</span><strong>${pk.insulation ? pk.insulation.walls : 'без утепления'}</strong></li>
          <li><span>Пол и перекрытия</span><strong>${pk.insulation ? pk.insulation.floor : 'без утепления'}</strong></li>
          <li><span>Кровля</span><strong>${pk.roof}</strong></li>
          <li><span>Фасад</span><strong>${pk.facade.replace(', окрашена на производстве', '')}</strong></li>
        </ul>
      </button>`
    }).join('')
    $$('[data-pack-id]', drawer).forEach((b) => b.addEventListener('click', () => selectProjectPack(b.dataset.packId)))
    $$('[data-cmp-pack]', drawer).forEach((b) => b.addEventListener('click', () => selectProjectPack(b.dataset.cmpPack)))
    const ctaH = $('[data-dp-cta-h]')
    if (ctaH) ctaH.textContent = `Рассчитаем стоимость ${p.word === 'Баня' ? 'бани' : 'дома'} ${p.short}`
    drawerForm.project.value = optName(p)
    drawerForm.comment.dataset.autoPack = '1'
    selectProjectPack(orderedPacks[0]?.id)
  } else {
    drawerFormGenericSlot.appendChild(drawerForm)
    $('[data-drawer-title]').innerHTML = DRAWER_GENERIC
  }
  stopAuto(false)
  if (drawer.open) drawer.close()
  if (p) {
    document.documentElement.classList.add('project-open')
    syncProjectUrl(p)
    drawer.show()
  } else {
    document.documentElement.classList.remove('project-open')
    drawer.showModal()
  }
  // прокрутку сбрасываем после открытия: у закрытого <dialog> scrollTop не применяется
  $('[data-drawer-panel]').scrollTop = 0
  drawerScroll.scrollTop = 0
  lastDrawerY = 0
  hdr.classList.remove('is-hidden')
  lenis?.stop()
  requestAnimationFrame(() => drawer.classList.add('is-open'))
  setTimeout(() => (p ? $('[data-drawer-close]') : drawerForm.name).focus({ preventScroll: true }), 350)
}
function closeDrawer(instant = false) {
  if (!drawer.open) return
  drawer.classList.remove('is-open')
  document.documentElement.classList.remove('project-open')
  hdr.classList.remove('is-hidden')
  syncProjectUrl(null)
  const finish = () => { drawer.close(); lenis?.start(); restartAuto() }
  if (instant || reduce) finish()
  else setTimeout(finish, 350)
}
$('[data-drawer-close]').addEventListener('click', () => closeDrawer())
drawer.addEventListener('cancel', (e) => { e.preventDefault(); closeDrawer() })
drawer.addEventListener('click', (e) => { if (e.target === drawer) closeDrawer() })
addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer.open && drawer.classList.contains('drawer--full') && !lb?.open) closeDrawer() })

/* ---------- Просмотр фото (Lightbox с зумом и перетаскиванием) ---------- */
const lb = $('[data-lb]')
const lbImg = $('[data-lb-img]')
const lbStage = $('[data-lb-stage]')
const lbCap = $('[data-lb-cap]')
const lbCount = $('[data-lb-count]')
const lbReset = $('[data-lb-reset]')
const lbPrev = $('[data-lb-prev]')
const lbNext = $('[data-lb-next]')
let lbList = []
let lbIdx = 0
let lbScale = 1
let lbX = 0
let lbY = 0
let lbDrag = null
let lbMoved = false

function applyLbTransform() {
  if (lbScale <= 1) { lbScale = 1; lbX = 0; lbY = 0 }
  lbImg.style.transform = `translate3d(${lbX}px, ${lbY}px, 0) scale(${lbScale})`
  lbImg.classList.toggle('is-zoomed', lbScale > 1)
  if (lbReset) lbReset.textContent = `${Math.round(lbScale * 100)}%`
}
function setLbScale(next) {
  lbScale = Math.min(3.5, Math.max(1, Math.round(next * 100) / 100))
  applyLbTransform()
}
function renderLb(k) {
  if (!lbList.length) return
  lbIdx = (k + lbList.length) % lbList.length
  const item = lbList[lbIdx]
  lbScale = 1; lbX = 0; lbY = 0
  lbImg.src = webpOf(item.src, false) || item.src
  lbImg.alt = item.cap || ''
  if (lbCap) lbCap.textContent = item.cap || ''
  if (lbCount) lbCount.textContent = `${lbIdx + 1} / ${lbList.length}`
  const multi = lbList.length > 1
  if (lbPrev) lbPrev.hidden = !multi
  if (lbNext) lbNext.hidden = !multi
  applyLbTransform()
}
function openLightbox(list, startIdx = 0) {
  if (!lb || !list.length) return
  lbList = list
  renderLb(startIdx)
  if (!lb.open) lb.showModal()
  lenis?.stop()
}
function closeLightbox() {
  if (!lb?.open) return
  lb.close()
  if (!drawer.open && !policy?.open) lenis?.start()
}

$('[data-dp-zoom]')?.addEventListener('click', () => { if (activeMedia.length) openLightbox(activeMedia, activeMediaIdx) })
$('[data-dp-zoom]')?.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && activeMedia.length) { e.preventDefault(); openLightbox(activeMedia, activeMediaIdx) } })
$('[data-lb-close]')?.addEventListener('click', closeLightbox)
$('[data-lb-in]')?.addEventListener('click', () => setLbScale(lbScale + 0.5))
$('[data-lb-out]')?.addEventListener('click', () => setLbScale(lbScale - 0.5))
lbReset?.addEventListener('click', () => setLbScale(1))
lbPrev?.addEventListener('click', () => renderLb(lbIdx - 1))
lbNext?.addEventListener('click', () => renderLb(lbIdx + 1))
lb?.addEventListener('cancel', (e) => { e.preventDefault(); closeLightbox() })
lbStage?.addEventListener('click', (e) => { if (e.target === lbStage) closeLightbox() })
lbImg?.addEventListener('click', (e) => {
  e.stopPropagation()
  if (lbMoved) { lbMoved = false; return }
  setLbScale(lbScale > 1 ? 1 : 2)
})
lbStage?.addEventListener('wheel', (e) => {
  e.preventDefault()
  setLbScale(lbScale + (e.deltaY < 0 ? 0.25 : -0.25))
}, { passive: false })
lbImg?.addEventListener('pointerdown', (e) => {
  if (lbScale <= 1) return
  lbDrag = { x: e.clientX - lbX, y: e.clientY - lbY, sx: e.clientX, sy: e.clientY }
  lbMoved = false
  lbImg.classList.add('is-dragging')
  lbImg.setPointerCapture(e.pointerId)
})
lbImg?.addEventListener('pointermove', (e) => {
  if (!lbDrag) return
  if (Math.hypot(e.clientX - lbDrag.sx, e.clientY - lbDrag.sy) > 4) lbMoved = true
  lbX = e.clientX - lbDrag.x
  lbY = e.clientY - lbDrag.y
  applyLbTransform()
})
lbImg?.addEventListener('pointerup', () => { lbDrag = null; lbImg.classList.remove('is-dragging') })
lbImg?.addEventListener('pointercancel', () => { lbDrag = null; lbImg.classList.remove('is-dragging') })
addEventListener('keydown', (e) => {
  if (!lb?.open) return
  if (e.key === 'ArrowRight') renderLb(lbIdx + 1)
  else if (e.key === 'ArrowLeft') renderLb(lbIdx - 1)
  else if (e.key === '+' || e.key === '=') setLbScale(lbScale + 0.5)
  else if (e.key === '-') setLbScale(lbScale - 0.5)
  else if (e.key === '0') setLbScale(1)
})

/* ---------- Политика конфиденциальности ---------- */
const policy = $('[data-policy]')
function openPolicy() {
  if (!policy) return
  stopAuto(false)
  policy.showModal()
  $('[data-policy-panel]').scrollTop = 0
  lenis?.stop()
  requestAnimationFrame(() => policy.classList.add('is-open'))
  setTimeout(() => $('[data-policy-close]')?.focus({ preventScroll: true }), 350)
}
function closePolicy() {
  if (!policy?.open) return
  policy.classList.remove('is-open')
  setTimeout(() => { policy.close(); lenis?.start(); restartAuto() }, reduce ? 0 : 450)
}
$('[data-policy-close]')?.addEventListener('click', closePolicy)
policy?.addEventListener('cancel', (e) => { e.preventDefault(); closePolicy() })
policy?.addEventListener('click', (e) => { if (e.target === policy) closePolicy() })

/* ---------- Проекты, которые уже стоят: список пар (проект слева, готовый дом справа) ---------- */
const BUILT_PAIRS = items.filter((p) => p.show_in_built && p.built).sort((a, b) => a.sort_order - b.sort_order)
$('[data-pairs]').innerHTML = BUILT_PAIRS.map((p, i) => {
  const featStr = p.features?.length ? ' · ' + p.features.join(' · ') : ''
  return `
  <article class="pair" data-up>
    <div class="pair__code">${String(i + 1).padStart(2, '0')}<br />${p.code}</div>
    <div class="pair__info">
      <span class="pair__area">${p.area_m2}${NB}м²</span>
      <span class="pair__specs">${specs(p)}${featStr}</span>
      <span class="pair__price">от ${rub(p.price_from_rub)}</span>
      <a class="pair__link" href="#contact" data-slug="${p.slug}">Смотреть проект →</a>
    </div>
    <div class="pair__photos">
      <a href="#contact" data-slug="${p.slug}" aria-label="Проект ${p.code}">
        ${picHtml(p.bg, `Проект ${p.code}`, { thumb: true })}
        <span class="pair__tag">Проект</span>
      </a>
      <a href="#contact" data-slug="${p.slug}" data-view="built" aria-label="Построенный дом ${p.code}, ${p.built.place}">
        ${picHtml(p.builtPhoto, `Построенный дом ${p.code}, ${p.built.place}`, { thumb: true })}
        <span class="pair__tag pair__tag--built">Построено · ${p.built.place}</span>
      </a>
    </div>
  </article>`
}).join('')

/* ---------- Комплектации ---------- */
$('[data-packs]').innerHTML = ['outer', 'turnkey', 'warm'].map((id) => packages.find((p) => p.id === id)).filter(Boolean).map((pk, i) => `
  <a href="#contact" class="pack${pk.id === 'warm' ? ' pack--deep' : ''}" data-up>
    <span class="pack__num">0${i + 1}${pk.alias ? ' · ' + pk.alias : ''}</span>
    <h3 class="pack__name">${pk.name}</h3>
    <p class="pack__text">${pk.purpose}</p>
    <ul>
      <li><span>Утепление стен</span>${pk.insulation ? pk.insulation.walls : 'без утепления'}</li>
      <li><span>Кровля</span>${pk.roof}</li>
      <li><span>Фасад</span>${pk.facade.replace(', окрашена на производстве', '')}</li>
    </ul>
    <div class="pack__price"><div><small>от, за м²</small><b>${pk.price_from_rub_m2.toLocaleString('ru-RU').replace(/\s/g, NB)}${NB}₽</b></div><span class="arrow">›</span></div>
  </a>`).join('')

/* ---------- Галерея ---------- */
{
  const galSources = [
    ...items.filter((p) => p.built).map((p) => ({ title: p.code, place: p.built.place, photos: p.built.photos })),
    ...(store.gallery_extra || []),
  ]
  const groups = galSources.map((b, gi) => b.photos.slice(0, 3).map((ph) => ({ g: gi, src: imgPath(ph), cap: b.place, alt: `${b.title}, ${b.place}` })))
  const rows = [[], []]
  for (let n = groups.flat().length, i = 0; i < n; i++) {
    const row = rows[i % 2]
    const last = row.at(-1)?.g
    const first = row[0]?.g
    const pick = groups.filter((gr) => gr.length && gr[0].g !== last).sort((x, y) => y.length - x.length || (x[0].g === first) - (y[0].g === first))[0]
      || groups.find((gr) => gr.length)
    row.push(pick.shift())
  }
  const rowHtml = (arr) => arr.map((ph) => `<figure data-gal-src="${ph.src}" data-gal-cap="${ph.alt}">${picHtml(ph.src, ph.alt, { thumb: true, attrs: 'width="680" height="510"' })}<figcaption>${ph.cap}</figcaption></figure>`).join('')
  $('[data-row="1"]').innerHTML = rowHtml(rows[0])
  $('[data-row="2"]').innerHTML = rowHtml(rows[1])
  const allGal = [...rows[0], ...rows[1]].map((ph) => ({ src: ph.src, cap: ph.alt }))
  $$('.gal__row figure').forEach((fig) => fig.addEventListener('click', () => {
    const idx = allGal.findIndex((x) => x.src === fig.dataset.galSrc)
    openLightbox(allGal, idx >= 0 ? idx : 0)
  }))
}

/* ---------- Появления ---------- */
function splitWords(el) {
  const out = []
  const walk = (node, inEm) => {
    ;[...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        n.textContent.split(/(\s+)/).forEach((t) => {
          if (!t) return
          if (/^\s+$/.test(t)) return out.push(document.createTextNode(' '))
          const w = document.createElement('span')
          w.className = 'sw'
          w.innerHTML = inEm ? `<span><em>${t}</em></span>` : `<span>${t}</span>`
          out.push(w)
        })
      } else if (n.nodeType === 1) walk(n, inEm || n.tagName === 'EM')
    })
  }
  walk(el, false)
  el.textContent = ''
  out.forEach((p) => el.appendChild(p))
  return $$('.sw > span', el)
}
$$('[data-split]').forEach((el) => {
  const words = splitWords(el)
  if (!reduce) gsap.from(words, { yPercent: 110, duration: 1.1, ease: EASE, stagger: 0.05, scrollTrigger: { trigger: el, start: 'top 88%', once: true } })
})
if (!reduce) {
  ScrollTrigger.batch('[data-up]', { start: 'top 92%', once: true, onEnter: (els) => gsap.from(els, { opacity: 0, y: 48, duration: 0.9, ease: EASE, stagger: 0.08, clearProps: 'transform,opacity' }) })
  cardBatchTriggers = ScrollTrigger.batch('.card', { start: 'top 92%', once: true, onEnter: (els) => gsap.from(els, { opacity: 0, y: 60, duration: 0.9, ease: EASE, stagger: 0.07, clearProps: 'transform,opacity' }) })
}
$$('[data-count]').forEach((el) => {
  if (reduce) return
  const to = Number(el.dataset.count); const o = { v: 0 }
  el.textContent = '0'
  ScrollTrigger.create({
    trigger: el, start: 'top 96%', once: true,
    onEnter: () => gsap.to(o, {
      v: to, duration: 0.55, ease: 'power2.out',
      onUpdate: () => (el.textContent = Math.round(o.v)),
      onComplete: () => (el.textContent = String(to)),
    }),
  })
})
{
  const m = $('[data-scrub]')
  if (isDesktopFine && !reduce) {
    m.innerHTML = m.textContent.split(' ').map((w) => `<span class="w">${w}</span>`).join(' ')
    gsap.to($$('.w', m), { opacity: 1, ease: 'none', stagger: 0.1, scrollTrigger: { trigger: m, start: 'top 85%', end: 'bottom 50%', scrub: true } })
  } else if (!reduce) {
    gsap.from(m, { opacity: 0.25, y: 20, duration: 0.7, ease: EASE, clearProps: 'transform,opacity', scrollTrigger: { trigger: m, start: 'top 88%', once: true } })
  }
}

/* ---------- Галерея по скроллу (десктоп; на тач-экранах — нативный горизонтальный свайп) ---------- */
if (!reduce && isDesktopFine) {
  gsap.fromTo('[data-row="1"]', { xPercent: 0 }, { xPercent: -18, ease: 'none', scrollTrigger: { trigger: '.gal', start: 'top bottom', end: 'bottom top', scrub: true } })
  gsap.fromTo('[data-row="2"]', { xPercent: -18 }, { xPercent: 0, ease: 'none', scrollTrigger: { trigger: '.gal', start: 'top bottom', end: 'bottom top', scrub: true } })
}
if (!reduce) {
  gsap.from('.cta__house', { x: 120, opacity: 0, duration: 1.2, ease: EASE, scrollTrigger: { trigger: '.cta', start: 'top 75%', once: true } })
}

/* ---------- Активный пункт меню (после закреплённых секций) ---------- */
;['#about', '#projects', '#built', '#packages'].forEach((id) => {
  ScrollTrigger.create({
    trigger: id, start: 'top 50%', end: 'bottom 50%',
    onToggle: (s) => $$('a', nav).forEach((a) => a.classList.toggle('is-on', s.isActive && a.getAttribute('href') === id)),
  })
})

/* ---------- Форма (в прототипе не отправляется) ---------- */
$$('[data-form]').forEach((f) => {
  const msg = $('[data-msg]', f); const phone = f.phone
  phone.addEventListener('input', () => {
    let d = phone.value.replace(/\D/g, '')
    if (!d) { phone.value = ''; return }
    if (d[0] === '8') d = '7' + d.slice(1)
    if (d[0] !== '7') d = '7' + d
    d = d.slice(0, 11)
    let s = '+7'
    if (d.length > 1) s += ' (' + d.slice(1, 4)
    if (d.length >= 4) s += ') ' + d.slice(4, 7)
    if (d.length >= 7) s += '-' + d.slice(7, 9)
    if (d.length >= 9) s += '-' + d.slice(9, 11)
    phone.value = s
  })
  f.addEventListener('submit', async (e) => {
    e.preventDefault()
    const okP = phone.value.replace(/\D/g, '').length === 11
    const okC = f.consent.checked
    phone.closest('.fld').classList.toggle('is-err', !okP)
    f.consent.closest('.chk').classList.toggle('is-err', !okC)
    msg.className = 'form__msg'
    if (!okP) { msg.textContent = 'Укажите телефон полностью'; phone.focus(); return }
    if (!okC) { msg.textContent = 'Нужно согласие на обработку данных'; return }
    const payload = {
      name: f.name?.value || '',
      phone: phone.value,
      project: f.project?.value || '',
      comment: f.comment?.value || '',
      source: f === drawerForm && activeProject ? `Карточка ${activeProject.code}` : 'Главная страница',
    }
    try {
      const r = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!r.ok) throw new Error('API error')
    } catch (err) {
      try {
        const curStore = JSON.parse(localStorage.getItem('dff_store_v2') || 'null') || store
        curStore.leads = [{ id: 'lead_' + Date.now(), created_at: new Date().toISOString(), status: 'new', ...payload }, ...(curStore.leads || [])]
        localStorage.setItem('dff_store_v2', JSON.stringify(curStore))
      } catch (e2) {}
    }
    msg.classList.add('ok')
    msg.textContent = 'Спасибо! Заявка отправлена, перезвоним в течение дня.'
    f.reset()
  })
})

/* ---------- Загрузка и интро ---------- */
function heroIntro() {
  if (reduce) return restartAuto()
  const tl = gsap.timeline({ onComplete: restartAuto })
  tl.fromTo(hdr, { y: -24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: EASE, clearProps: 'transform,translate,opacity' }, 0.1)
}
if (document.documentElement.classList.contains('intro-seen') || reduce) heroIntro()
else {
  lenis?.stop()
  const tl = gsap.timeline({ onComplete: () => { try { sessionStorage.setItem('dff3_intro', '1') } catch (e) {} $('.loader').remove(); lenis?.start() } })
  tl.to('.loader__mark', { opacity: 1, y: 0, duration: 0.5, ease: EASE })
    .to('[data-loader-bar]', { scaleX: 1, duration: 0.75, ease: 'power2.inOut' }, 0.05)
    .to('.loader', { clipPath: 'inset(0 0 100% 0)', duration: 0.65, ease: 'power4.inOut' }, '+=0.05')
    .add(heroIntro(), '-=0.4')
}

addEventListener('load', () => {
  ScrollTrigger.refresh()
  const slug = new URLSearchParams(location.search).get('project')
  if (slug && bySlug[slug]) openDrawer(slug)
})
