// Лёгкий клиентский скрипт (< 4 КБ) для статически пререндеренных SEO-страниц
// (каталог, категории, страницы проектов, комплектации, построенные дома, контакты).
// Без GSAP и Lenis — контент и разметка доступны сразу в первом HTML.
import './style.css'

const $ = (s, r = document) => r.querySelector(s)
const $$ = (s, r = document) => [...r.querySelectorAll(s)]
const NB = '\u00A0'
const rub = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/\s/g, NB) + NB + '₽'

// Мобильное меню
const nav = $('[data-nav]')
const burger = $('[data-burger]')
if (burger && nav) {
  burger.addEventListener('click', () => {
    const open = !nav.classList.contains('is-open')
    nav.classList.toggle('is-open', open)
    burger.setAttribute('aria-expanded', String(open))
  })
  document.addEventListener('click', (e) => {
    if (nav.classList.contains('is-open') && !e.target.closest('[data-hdr]')) {
      nav.classList.remove('is-open')
      burger.setAttribute('aria-expanded', 'false')
    }
  })
}

// Галерея и переключатель комплектаций на странице проекта
const mainImg = $('[data-sp-img]')
const mainCap = $('[data-sp-cap]')
const thumbBtns = $$('[data-sp-thumb]')
let mediaList = thumbBtns.map((b) => ({ src: b.dataset.spSrc, cap: b.dataset.spCap || '' }))
if (!mediaList.length && mainImg) {
  mediaList = [{ src: mainImg.dataset.spFull || mainImg.src, cap: mainCap?.textContent || '' }]
}
let mediaIdx = 0

function showMedia(k) {
  if (!mainImg || !mediaList[k]) return
  mediaIdx = k
  mainImg.src = mediaList[k].src
  if (mainCap) mainCap.textContent = mediaList[k].cap
  thumbBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === k)))
}
thumbBtns.forEach((b, i) => b.addEventListener('click', () => showMedia(i)))

const packBtns = $$('[data-sp-pack]')
const cmpCards = $$('[data-sp-cmp]')
const buyLbl = $('[data-sp-buy-lbl]')
const buyVal = $('[data-sp-buy-val]')
const leadForm = $('[data-form]')

function selectPack(id) {
  const btn = packBtns.find((b) => b.dataset.spPack === id)
  if (!btn) return
  const name = btn.dataset.spPackName || ''
  const area = Number(btn.dataset.spArea || 0)
  const total = Number(btn.dataset.spTotal || 0)
  packBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.spPack === id)))
  cmpCards.forEach((c) => c.classList.toggle('is-on', c.dataset.spCmp === id))
  if (buyLbl) buyLbl.textContent = `${name} · ${area}${NB}м²`
  if (buyVal) buyVal.textContent = `от ${rub(total)}`
  if (leadForm?.comment && (!leadForm.comment.value || leadForm.comment.dataset.autoPack === '1')) {
    leadForm.comment.value = `Комплектация: ${name}`
    leadForm.comment.dataset.autoPack = '1'
  }
}
packBtns.forEach((b) => b.addEventListener('click', () => selectPack(b.dataset.spPack)))
cmpCards.forEach((c) => c.addEventListener('click', () => selectPack(c.dataset.spCmp)))
leadForm?.comment?.addEventListener('input', () => { delete leadForm.comment.dataset.autoPack })

// Лайтбокс для фото и планировок
const lb = $('[data-lb]')
const lbImg = $('[data-lb-img]')
const lbCap = $('[data-lb-cap]')
const lbCount = $('[data-lb-count]')
const lbPrev = $('[data-lb-prev]')
const lbNext = $('[data-lb-next]')
let lbList = []
let lbIdx = 0

function renderLb(k) {
  if (!lbList.length || !lbImg) return
  lbIdx = (k + lbList.length) % lbList.length
  const it = lbList[lbIdx]
  lbImg.src = it.src
  lbImg.alt = it.cap || ''
  if (lbCap) lbCap.textContent = it.cap || ''
  if (lbCount) lbCount.textContent = `${lbIdx + 1} / ${lbList.length}`
  const multi = lbList.length > 1
  if (lbPrev) lbPrev.hidden = !multi
  if (lbNext) lbNext.hidden = !multi
}
function openLb(list, idx = 0) {
  if (!lb || !list.length) return
  lbList = list
  renderLb(idx)
  if (!lb.open) lb.showModal()
}
function closeLb() { if (lb?.open) lb.close() }

$('[data-sp-zoom]')?.addEventListener('click', () => openLb(mediaList, mediaIdx))
const planBtns = $$('[data-sp-plan]')
if (planBtns.length) {
  const planList = planBtns.map((b) => ({ src: b.dataset.spPlan, cap: b.dataset.spCap || '' }))
  planBtns.forEach((b, i) => b.addEventListener('click', () => openLb(planList, i)))
}
const galFigs = $$('[data-sp-gal]')
if (galFigs.length) {
  const galList = galFigs.map((f) => ({ src: f.dataset.spGal, cap: f.dataset.spCap || '' }))
  galFigs.forEach((f, i) => f.addEventListener('click', () => openLb(galList, i)))
}
$('[data-lb-close]')?.addEventListener('click', closeLb)
lbPrev?.addEventListener('click', () => renderLb(lbIdx - 1))
lbNext?.addEventListener('click', () => renderLb(lbIdx + 1))
$('[data-lb-stage]')?.addEventListener('click', (e) => { if (e.target === e.currentTarget) closeLb() })
addEventListener('keydown', (e) => {
  if (!lb?.open) return
  if (e.key === 'ArrowRight') renderLb(lbIdx + 1)
  else if (e.key === 'ArrowLeft') renderLb(lbIdx - 1)
})

// Маска телефона и отправка заявки в /api/leads
$$('[data-form]').forEach((f) => {
  const msg = $('[data-msg]', f)
  const phone = f.phone
  if (!phone) return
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
    phone.closest('.fld')?.classList.toggle('is-err', !okP)
    f.consent.closest('.chk')?.classList.toggle('is-err', !okC)
    msg.className = 'form__msg'
    if (!okP) { msg.textContent = 'Укажите телефон полностью'; phone.focus(); return }
    if (!okC) { msg.textContent = 'Нужно согласие на обработку данных'; return }
    const payload = {
      name: f.name?.value || '',
      phone: phone.value,
      project: f.project?.value || f.dataset.defaultProject || '',
      comment: f.comment?.value || '',
      source: f.dataset.source || document.title,
    }
    try {
      const r = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!r.ok) throw new Error('API error')
    } catch (err) {}
    msg.classList.add('ok')
    msg.textContent = 'Спасибо! Заявка отправлена, перезвоним в течение дня.'
    f.reset()
  })
})
