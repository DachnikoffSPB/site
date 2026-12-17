import './admin.css'
import defaultStore from './data/store.json'

const $ = (s, r = document) => r.querySelector(s)
const $$ = (s, r = document) => [...r.querySelectorAll(s)]
const rub = (n) => Number(n || 0).toLocaleString('ru-RU') + ' ₽'
const escAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escText = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function packRate(p, pk) {
  if (p?.custom_tariffs && Number(p.tariffs?.[pk.id]) > 0) return Number(p.tariffs[pk.id])
  return Number(pk.price_from_rub_m2 || 0)
}
function projectMinPrice(p) {
  const rates = (store?.packages || []).map((pk) => packRate(p, pk)).filter((r) => r > 0)
  const minRate = rates.length ? Math.min(...rates) : 0
  return Math.round((Number(p.area_m2) || 0) * minRate)
}

let store = null
let editingSlug = null
let draftPhotos = []
let draftPlans = []
let draftBuiltPhotos = []

/* ---------- Toast ---------- */
let toastT = null
function toast(text) {
  const el = $('[data-toast]')
  el.textContent = text
  el.hidden = false
  clearTimeout(toastT)
  toastT = setTimeout(() => { el.hidden = true }, 2600)
}

/* ---------- API ---------- */
async function fetchStore() {
  try {
    const r = await fetch('/api/data', { cache: 'no-store' })
    if (r.ok) return await r.json()
  } catch (e) {}
  try {
    const saved = localStorage.getItem('dff_store_v2')
    if (saved) return JSON.parse(saved)
  } catch (e) {}
  return structuredClone(defaultStore)
}

async function saveStore(msg = 'Изменения сохранены') {
  try {
    localStorage.setItem('dff_store_v2', JSON.stringify(store))
  } catch (e) {}
  try {
    const r = await fetch('/api/data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(store),
    })
    if (!r.ok) throw new Error('API save failed')
    toast(msg)
  } catch (e) {
    toast(msg + ' (локально)')
  }
}

async function uploadFile(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(fr.result)
    fr.onerror = reject
    fr.readAsDataURL(file)
  })
  try {
    const r = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: file.name, dataUrl }),
    })
    if (r.ok) {
      const json = await r.json()
      if (json.url) return json.url
    }
  } catch (e) {}
  return dataUrl
}

/* ---------- Вкладки ---------- */
$$('[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const t = btn.dataset.tab
    $$('[data-tab]').forEach((b) => {
      const on = b === btn
      b.classList.toggle('is-on', on)
      b.setAttribute('aria-selected', String(on))
    })
    $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== t })
  })
})

/* ---------- Рендер: Заявки ---------- */
function renderLeads() {
  const list = store.leads || []
  const newCount = list.filter((l) => l.status === 'new').length
  $('[data-leads-badge]').textContent = String(newCount || list.length)
  const wrap = $('[data-leads-list]')
  if (!list.length) {
    wrap.innerHTML = '<div class="adm-empty">Пока нет заявок. Отправьте тестовую заявку с главной страницы или карточки проекта — она сразу появится здесь.</div>'
    return
  }
  wrap.innerHTML = list.map((l) => {
    const dt = l.created_at ? new Date(l.created_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
    return `
    <article class="adm-lead" data-lead-id="${l.id}">
      <div class="adm-lead__main">
        <div class="adm-lead__top">
          <strong>${l.name || 'Без имени'}</strong>
          <a class="adm-lead__tel" href="tel:${(l.phone || '').replace(/[^\d+]/g, '')}">${l.phone || ''}</a>
          <span class="adm-lead__date">${dt}${l.source ? ' · ' + l.source : ''}</span>
        </div>
        <div class="adm-lead__meta">
          ${l.project ? `<b>Проект:</b> ${l.project}` : '<b>Проект:</b> не выбран'}
          ${l.comment ? ` · <b>Комментарий:</b> ${l.comment}` : ''}
        </div>
      </div>
      <div class="adm-lead__ctrl">
        <select class="adm-status" data-lead-status="${l.id}" data-s="${l.status || 'new'}">
          <option value="new"${l.status === 'new' ? ' selected' : ''}>Новая</option>
          <option value="work"${l.status === 'work' ? ' selected' : ''}>В работе</option>
          <option value="done"${l.status === 'done' ? ' selected' : ''}>Закрыта</option>
        </select>
        <button class="adm-btn adm-btn--danger adm-btn--sm" type="button" data-lead-del="${l.id}">Удалить</button>
      </div>
    </article>`
  }).join('')

  $$('[data-lead-status]', wrap).forEach((sel) => {
    sel.addEventListener('change', async () => {
      const item = store.leads.find((x) => x.id === sel.dataset.leadStatus)
      if (!item) return
      item.status = sel.value
      sel.dataset.s = sel.value
      await saveStore('Статус заявки обновлён')
      renderLeads()
    })
  })
  $$('[data-lead-del]', wrap).forEach((btn) => {
    btn.addEventListener('click', async () => {
      store.leads = store.leads.filter((x) => x.id !== btn.dataset.leadDel)
      await saveStore('Заявка удалена')
      renderLeads()
    })
  })
}

/* ---------- Рендер: Цены комплектаций ---------- */
function renderPackages() {
  const ordered = ['outer', 'turnkey', 'warm'].map((id) => store.packages.find((p) => p.id === id)).filter(Boolean)
  $('[data-packs-editor]').innerHTML = ordered.map((pk) => `
    <label class="adm-pack-item">
      <b>${pk.name}</b>
      <small>${pk.purpose}</small>
      <div class="adm-pack-input">
        <input type="number" min="1000" step="500" data-pack-price="${pk.id}" value="${pk.price_from_rub_m2}" />
        <span>₽/м²</span>
      </div>
    </label>`).join('')
}

$('[data-save-packs]').addEventListener('click', async () => {
  $$('[data-pack-price]').forEach((inp) => {
    const pk = store.packages.find((p) => p.id === inp.dataset.packPrice)
    if (pk) pk.price_from_rub_m2 = Math.max(0, Number(inp.value) || 0)
  })
  await saveStore('Тарифы комплектаций сохранены')
  renderProjects()
})

/* ---------- Рендер: Список проектов ---------- */
function renderProjects() {
  const q = ($('[data-search]').value || '').trim().toLowerCase()
  const list = [...(store.projects || [])]
    .sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99))
    .filter((p) => !q || p.code.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q))

  $('[data-projects-badge]').textContent = String(store.projects.length)
  const wrap = $('[data-projects-list]')
  if (!list.length) {
    wrap.innerHTML = '<div class="adm-empty">Проекты не найдены.</div>'
    return
  }

  wrap.innerHTML = list.map((p) => {
    const thumb = (p.photos && p.photos[0]) || p.render || '/img/renders/kd183.jpg'
    const visible = p.is_visible !== false
    return `
    <article class="adm-proj${visible ? '' : ' is-off'}">
      <img class="adm-proj__img" src="${thumb}" alt="${p.code}" loading="lazy" />
      <div class="adm-proj__info">
        <div class="adm-proj__head">
          <b>${p.code}</b>
          <span class="adm-proj__specs">${p.area_m2} м² · ${p.size} · ${p.type === 'banya' ? 'Баня' : p.floors + ' эт.'} · от ${rub(projectMinPrice(p))}</span>
        </div>
        <div class="adm-tags">
          ${visible ? '' : '<span class="adm-tag adm-tag--off">Скрыт на сайте</span>'}
          ${p.custom_tariffs ? '<span class="adm-tag">Уникальный тариф</span>' : ''}
          ${p.show_in_hero ? '<span class="adm-tag adm-tag--hero">На главной (Hero)</span>' : ''}
          ${p.show_in_built ? '<span class="adm-tag adm-tag--built">В блоке «Уже стоят»</span>' : ''}
          ${p.built_house ? `<span class="adm-tag">Построен: ${p.built_house.place} (${p.built_house.photos?.length || 0} фото)</span>` : ''}
          ${p.plans?.length ? `<span class="adm-tag">Планировки: ${p.plans.length}</span>` : ''}
        </div>
      </div>
      <div class="adm-proj__ctrl">
        <button class="adm-btn adm-btn--ghost adm-btn--sm" type="button" data-toggle-vis="${p.slug}">${visible ? 'Скрыть' : 'Показать'}</button>
        <button class="adm-btn adm-btn--ink adm-btn--sm" type="button" data-edit-proj="${p.slug}">Редактировать</button>
        <button class="adm-btn adm-btn--danger adm-btn--sm" type="button" data-del-proj="${p.slug}">Удалить</button>
      </div>
    </article>`
  }).join('')

  $$('[data-toggle-vis]', wrap).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = store.projects.find((x) => x.slug === btn.dataset.toggleVis)
      if (!p) return
      p.is_visible = p.is_visible === false
      await saveStore(p.is_visible ? `Проект «${p.code}» включён` : `Проект «${p.code}» скрыт`)
      renderProjects()
    })
  })
  $$('[data-edit-proj]', wrap).forEach((btn) => {
    btn.addEventListener('click', () => openProjectModal(btn.dataset.editProj))
  })
  $$('[data-del-proj]', wrap).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = store.projects.find((x) => x.slug === btn.dataset.delProj)
      if (!p || !confirm(`Удалить проект «${p.code}»?`)) return
      store.projects = store.projects.filter((x) => x.slug !== p.slug)
      await saveStore(`Проект «${p.code}» удалён`)
      renderProjects()
    })
  })
}

$('[data-search]').addEventListener('input', renderProjects)

/* ---------- Рендер и редактирование: Частые вопросы (FAQ) ---------- */
function ensureFaqList() {
  if (!Array.isArray(store.faq)) {
    store.faq = structuredClone(defaultStore.faq || [])
  }
  return store.faq
}

function renderFaq() {
  const list = ensureFaqList()
  $('[data-faq-badge]').textContent = String(list.length)
  const wrap = $('[data-faq-list]')
  if (!list.length) {
    wrap.innerHTML = '<div class="adm-empty">Вопросов пока нет. Нажмите «+ Добавить вопрос», чтобы добавить первый пункт FAQ (когда список пуст, блок на главной скрывается).</div>'
    return
  }
  wrap.innerHTML = list.map((it, idx) => `
    <article class="adm-faq-item" data-faq-idx="${idx}">
      <div class="adm-faq-item__head">
        <span class="adm-faq-item__num">${String(idx + 1).padStart(2, '0')}${idx === 0 ? ' · открыт по умолчанию' : ''}</span>
        <div class="adm-faq-item__ctrl">
          <button class="adm-btn adm-btn--ghost adm-btn--sm" type="button" data-faq-up="${idx}"${idx === 0 ? ' disabled' : ''} title="Поднять выше">↑</button>
          <button class="adm-btn adm-btn--ghost adm-btn--sm" type="button" data-faq-dn="${idx}"${idx === list.length - 1 ? ' disabled' : ''} title="Опустить ниже">↓</button>
          <button class="adm-btn adm-btn--danger adm-btn--sm" type="button" data-faq-del="${idx}">Удалить</button>
        </div>
      </div>
      <label class="adm-fld">
        <span>Вопрос</span>
        <input type="text" data-faq-q="${idx}" value="${escAttr(it.q || '')}" placeholder="Например: Сколько стоит построить каркасный дом под ключ?" />
      </label>
      <label class="adm-fld">
        <span>Ответ</span>
        <textarea rows="3" data-faq-a="${idx}" placeholder="Подробный ответ для клиента…">${escText(it.a || '')}</textarea>
      </label>
    </article>`).join('')

  $$('[data-faq-q]', wrap).forEach((inp) => {
    inp.addEventListener('input', () => {
      const i = Number(inp.dataset.faqQ)
      if (store.faq[i]) store.faq[i].q = inp.value
    })
  })
  $$('[data-faq-a]', wrap).forEach((ta) => {
    ta.addEventListener('input', () => {
      const i = Number(ta.dataset.faqA)
      if (store.faq[i]) store.faq[i].a = ta.value
    })
  })
  $$('[data-faq-up]', wrap).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const i = Number(btn.dataset.faqUp)
      moveItem(store.faq, i, i - 1)
      renderFaq()
      await saveStore('Порядок вопросов обновлён')
    })
  })
  $$('[data-faq-dn]', wrap).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const i = Number(btn.dataset.faqDn)
      moveItem(store.faq, i, i + 1)
      renderFaq()
      await saveStore('Порядок вопросов обновлён')
    })
  })
  $$('[data-faq-del]', wrap).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const i = Number(btn.dataset.faqDel)
      const q = (store.faq[i]?.q || '').trim()
      if (q && !confirm(`Удалить вопрос «${q}»?`)) return
      store.faq.splice(i, 1)
      renderFaq()
      await saveStore('Вопрос удалён')
    })
  })
}

$('[data-add-faq]').addEventListener('click', () => {
  const list = ensureFaqList()
  list.push({ id: 'faq_' + Date.now(), q: '', a: '' })
  renderFaq()
  const lastIdx = list.length - 1
  const inp = $(`[data-faq-q="${lastIdx}"]`)
  if (inp) {
    inp.scrollIntoView({ behavior: 'smooth', block: 'center' })
    inp.focus()
  }
})

$('[data-save-faq]').addEventListener('click', async () => {
  const list = ensureFaqList()
  const cleaned = list
    .map((it, idx) => ({
      id: it.id || `faq_${idx + 1}`,
      q: String(it.q || '').trim(),
      a: String(it.a || '').trim(),
    }))
    .filter((it) => it.q || it.a)
  const incomplete = cleaned.find((it) => !it.q || !it.a)
  if (incomplete) {
    toast('Заполните и вопрос, и ответ во всех пунктах')
    return
  }
  store.faq = cleaned
  renderFaq()
  await saveStore('Частые вопросы сохранены')
})

/* ---------- Модалка проекта ---------- */
const modal = $('[data-proj-modal]')
const form = $('[data-proj-form]')

function moveItem(arr, from, to) {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return
  const [item] = arr.splice(from, 1)
  arr.splice(to, 0, item)
}

function bindDragReorder(container, selector, arr, rerender) {
  let dragIdx = -1
  $$(selector, container).forEach((el, idx) => {
    el.addEventListener('dragstart', (e) => {
      dragIdx = idx
      el.classList.add('is-dragging')
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', String(idx))
    })
    el.addEventListener('dragover', (e) => {
      e.preventDefault()
      if (dragIdx !== -1 && dragIdx !== idx) el.classList.add('is-over')
    })
    el.addEventListener('dragleave', () => el.classList.remove('is-over'))
    el.addEventListener('drop', (e) => {
      e.preventDefault()
      el.classList.remove('is-over')
      if (dragIdx !== -1 && dragIdx !== idx) {
        moveItem(arr, dragIdx, idx)
        dragIdx = -1
        rerender()
      }
    })
    el.addEventListener('dragend', () => {
      dragIdx = -1
      $$(selector, container).forEach((x) => x.classList.remove('is-dragging', 'is-over'))
    })
  })
}

function renderPhotoGrid(el, arr, emptyText, showCoverBadge, rerender) {
  el.innerHTML = arr.length
    ? arr.map((src, i) => `
      <div class="adm-thumb" draggable="true">
        <div class="adm-thumb__pic">
          <img src="${src}" alt="" />
          ${showCoverBadge && i === 0 ? '<span class="adm-thumb__cover">Обложка</span>' : ''}
        </div>
        <div class="adm-thumb__bar">
          <button type="button" data-mv-l="${i}" title="Влево" aria-label="Переместить влево"${i === 0 ? ' disabled' : ''}>←</button>
          <button type="button" data-mv-r="${i}" title="Вправо" aria-label="Переместить вправо"${i === arr.length - 1 ? ' disabled' : ''}>→</button>
          <button type="button" class="is-del" data-rm="${i}" title="Удалить" aria-label="Удалить">×</button>
        </div>
      </div>`).join('')
    : `<span class="adm-sub">${emptyText}</span>`

  $$('[data-mv-l]', el).forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.mvL); moveItem(arr, i, i - 1); rerender() }))
  $$('[data-mv-r]', el).forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.mvR); moveItem(arr, i, i + 1); rerender() }))
  $$('[data-rm]', el).forEach((b) => b.addEventListener('click', () => { arr.splice(Number(b.dataset.rm), 1); rerender() }))
  bindDragReorder(el, '.adm-thumb', arr, rerender)
}

function renderDraftPhotos() {
  renderPhotoGrid($('[data-edit-photos]'), draftPhotos, 'Нет загруженных фото', true, renderDraftPhotos)
}

function renderDraftPlans() {
  const el = $('[data-edit-plans]')
  el.innerHTML = draftPlans.length
    ? draftPlans.map((pl, i) => `
      <div class="adm-plan-row" draggable="true">
        <img src="${pl.src}" alt="" />
        <input type="text" value="${pl.label || ''}" data-plan-lbl="${i}" placeholder="Подпись (например, План 1-го этажа)" />
        <div class="adm-plan-acts">
          <button class="adm-btn adm-btn--ghost adm-btn--sm" type="button" data-plan-up="${i}" title="Выше" aria-label="Выше"${i === 0 ? ' disabled' : ''}>↑</button>
          <button class="adm-btn adm-btn--ghost adm-btn--sm" type="button" data-plan-dn="${i}" title="Ниже" aria-label="Ниже"${i === draftPlans.length - 1 ? ' disabled' : ''}>↓</button>
          <button class="adm-btn adm-btn--danger adm-btn--sm" type="button" data-rm-plan="${i}">Удалить</button>
        </div>
      </div>`).join('')
    : '<span class="adm-sub">Планировки пока не добавлены</span>'
  $$('[data-plan-lbl]', el).forEach((inp) => inp.addEventListener('input', () => {
    draftPlans[Number(inp.dataset.planLbl)].label = inp.value
  }))
  $$('[data-plan-up]', el).forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.planUp); moveItem(draftPlans, i, i - 1); renderDraftPlans() }))
  $$('[data-plan-dn]', el).forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.planDn); moveItem(draftPlans, i, i + 1); renderDraftPlans() }))
  $$('[data-rm-plan]', el).forEach((b) => b.addEventListener('click', () => {
    draftPlans.splice(Number(b.dataset.rmPlan), 1)
    renderDraftPlans()
  }))
  bindDragReorder(el, '.adm-plan-row', draftPlans, renderDraftPlans)
}

function renderDraftBuiltPhotos() {
  renderPhotoGrid($('[data-edit-built-photos]'), draftBuiltPhotos, 'Фото построенного дома не добавлены', true, renderDraftBuiltPhotos)
}

function syncModalFieldVisibility() {
  const custom = form.custom_tariffs.checked
  $('[data-custom-tariffs-fields]').style.display = custom ? '' : 'none'
  const hint = $('[data-tariffs-hint]')
  if (hint) {
    if (custom) {
      hint.textContent = 'Цена на сайте будет считаться по указанным ниже тарифам × площадь дома.'
    } else {
      const def = ['outer', 'turnkey', 'warm']
        .map((id) => store.packages.find((pk) => pk.id === id))
        .filter(Boolean)
        .map((pk) => `${pk.name} — ${Number(pk.price_from_rub_m2).toLocaleString('ru-RU')} ₽/м²`)
        .join(' · ')
      hint.textContent = `Используются общие тарифы: ${def}`
    }
  }
  $$('[data-hero-fields]').forEach((el) => { el.style.display = form.show_in_hero.checked ? '' : 'none' })
  $('[data-built-fields]').style.display = form.has_built.checked || form.show_in_built.checked ? '' : 'none'
}
form.custom_tariffs.addEventListener('change', syncModalFieldVisibility)
form.show_in_hero.addEventListener('change', syncModalFieldVisibility)
form.has_built.addEventListener('change', syncModalFieldVisibility)
form.show_in_built.addEventListener('change', () => {
  if (form.show_in_built.checked) form.has_built.checked = true
  syncModalFieldVisibility()
})

function openProjectModal(slug = null) {
  editingSlug = slug
  const p = slug ? store.projects.find((x) => x.slug === slug) : null
  $('[data-modal-title]').textContent = p ? `Редактировать: ${p.code}` : 'Новый проект'
  $('[data-modal-delete]').hidden = !p

  form.code.value = p?.code || ''
  form.slug.value = p?.slug || ''
  form.type.value = p?.type || 'house'
  form.area_m2.value = p?.area_m2 ?? 80
  form.size.value = p?.size || '8 × 10 м'
  form.floors.value = p?.floors ?? 1
  form.bedrooms.value = p?.bedrooms ?? ''
  form.sort_order.value = p?.sort_order ?? store.projects.length + 1
  form.features.value = (p?.features || []).join(', ')
  form.is_visible.checked = p ? p.is_visible !== false : true

  const defRate = (id) => store.packages.find((pk) => pk.id === id)?.price_from_rub_m2 ?? 0
  form.custom_tariffs.checked = Boolean(p?.custom_tariffs)
  form.tariff_outer.value = p?.tariffs?.outer ?? defRate('outer')
  form.tariff_turnkey.value = p?.tariffs?.turnkey ?? defRate('turnkey')
  form.tariff_warm.value = p?.tariffs?.warm ?? defRate('warm')

  form.show_in_hero.checked = Boolean(p?.show_in_hero)
  form.hero_title.value = p?.hero_title || ''
  form.hero_tab.value = p?.hero_tab || ''
  form.hero_order.value = p?.hero_order ?? 10
  form.hero_photo.value = p?.hero_photo || ''

  form.has_built.checked = Boolean(p?.built_house)
  form.show_in_built.checked = Boolean(p?.show_in_built)
  form.built_place.value = p?.built_house?.place || ''

  draftPhotos = [...(p?.photos?.length ? p.photos : p?.render ? [p.render] : [])]
  draftPlans = (p?.plans || []).map((pl) => ({ ...pl }))
  draftBuiltPhotos = [...(p?.built_house?.photos || [])]

  renderDraftPhotos()
  renderDraftPlans()
  renderDraftBuiltPhotos()
  syncModalFieldVisibility()
  modal.showModal()
}

$('[data-add-project]').addEventListener('click', () => openProjectModal(null))
$('[data-modal-close]').addEventListener('click', () => modal.close())
$('[data-modal-cancel]').addEventListener('click', () => modal.close())
$('[data-modal-delete]').addEventListener('click', async () => {
  if (!editingSlug) return
  const p = store.projects.find((x) => x.slug === editingSlug)
  if (!p || !confirm(`Удалить проект «${p.code}»?`)) return
  store.projects = store.projects.filter((x) => x.slug !== editingSlug)
  await saveStore(`Проект «${p.code}» удалён`)
  modal.close()
  renderProjects()
})

// Загрузка фото / планировок / фото Hero / построенного дома
$('[data-upload-photos]').addEventListener('change', async (e) => {
  for (const f of e.target.files) draftPhotos.push(await uploadFile(f))
  e.target.value = ''
  renderDraftPhotos()
})
$('[data-add-url-photos]').addEventListener('click', () => {
  const inp = $('[data-url-photos]')
  if (inp.value.trim()) { draftPhotos.push(inp.value.trim()); inp.value = ''; renderDraftPhotos() }
})

$('[data-upload-plans]').addEventListener('change', async (e) => {
  for (const f of e.target.files) {
    const url = await uploadFile(f)
    draftPlans.push({ src: url, label: `План ${draftPlans.length + 1}-го этажа` })
  }
  e.target.value = ''
  renderDraftPlans()
})
$('[data-add-url-plans]').addEventListener('click', () => {
  const inp = $('[data-url-plans]')
  if (inp.value.trim()) {
    draftPlans.push({ src: inp.value.trim(), label: `План ${draftPlans.length + 1}-го этажа` })
    inp.value = ''
    renderDraftPlans()
  }
})

$('[data-upload-hero]').addEventListener('change', async (e) => {
  const f = e.target.files?.[0]
  if (f) form.hero_photo.value = await uploadFile(f)
  e.target.value = ''
})

$('[data-upload-built]').addEventListener('change', async (e) => {
  for (const f of e.target.files) draftBuiltPhotos.push(await uploadFile(f))
  e.target.value = ''
  renderDraftBuiltPhotos()
})
$('[data-add-url-built]').addEventListener('click', () => {
  const inp = $('[data-url-built]')
  if (inp.value.trim()) { draftBuiltPhotos.push(inp.value.trim()); inp.value = ''; renderDraftBuiltPhotos() }
})

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  const slug = form.slug.value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-')
  if (!slug) return
  const existing = editingSlug ? store.projects.find((x) => x.slug === editingSlug) : null
  const mainPhoto = draftPhotos[0] || existing?.render || '/img/renders/kd183.jpg'
  const builtHouse = form.has_built.checked || form.show_in_built.checked
    ? { place: form.built_place.value.trim() || 'Ленобласть', photos: draftBuiltPhotos }
    : null

  const updated = {
    id: existing?.id || Math.max(0, ...store.projects.map((x) => x.id || 0)) + 1,
    code: form.code.value.trim(),
    slug,
    type: form.type.value,
    floors: Math.max(1, Number(form.floors.value) || 1),
    area_m2: Math.max(1, Number(form.area_m2.value) || 50),
    size: form.size.value.trim(),
    bedrooms: form.bedrooms.value === '' ? null : Number(form.bedrooms.value),
    features: form.features.value.split(',').map((s) => s.trim()).filter(Boolean),
    custom_tariffs: form.custom_tariffs.checked,
    tariffs: form.custom_tariffs.checked
      ? {
          outer: Math.max(0, Number(form.tariff_outer.value) || 0),
          turnkey: Math.max(0, Number(form.tariff_turnkey.value) || 0),
          warm: Math.max(0, Number(form.tariff_warm.value) || 0),
        }
      : null,
    sort_order: Number(form.sort_order.value) || 99,
    is_visible: form.is_visible.checked,
    render: mainPhoto,
    cut: existing && existing.render === mainPhoto ? existing.cut : mainPhoto,
    photos: draftPhotos.length ? draftPhotos : [mainPhoto],
    plans: draftPlans.filter((pl) => pl.src),
    show_in_hero: form.show_in_hero.checked,
    hero_order: Number(form.hero_order.value) || 99,
    hero_title: form.hero_title.value.trim(),
    hero_tab: form.hero_tab.value.trim(),
    hero_photo: form.hero_photo.value.trim(),
    ...(existing?.hero_pos ? { hero_pos: existing.hero_pos } : {}),
    ...(existing?.hero_pos_mobile ? { hero_pos_mobile: existing.hero_pos_mobile } : {}),
    show_in_built: form.show_in_built.checked,
    built_house: builtHouse,
  }

  if (existing) {
    const idx = store.projects.findIndex((x) => x.slug === editingSlug)
    store.projects[idx] = updated
  } else {
    store.projects.push(updated)
  }
  await saveStore(existing ? `Проект «${updated.code}» обновлён` : `Проект «${updated.code}» добавлен`)
  modal.close()
  renderProjects()
})

/* ---------- Авторизация и старт ---------- */
const AUTH_KEY = 'dff_admin_auth_v1'
const authBox = $('[data-auth]')
const authForm = $('[data-auth-form]')
const authErr = $('[data-auth-err]')
const shell = $('[data-shell]')

async function enterAdmin() {
  authBox.hidden = true
  shell.hidden = false
  store = await fetchStore()
  renderLeads()
  renderPackages()
  renderProjects()
  renderFaq()
}

authForm.addEventListener('submit', (e) => {
  e.preventDefault()
  const ok = authForm.login.value.trim() === 'admin' && authForm.password.value === 'admin'
  authErr.hidden = ok
  if (!ok) {
    authForm.password.value = ''
    authForm.password.focus()
    return
  }
  try { sessionStorage.setItem(AUTH_KEY, '1') } catch (err) {}
  authForm.reset()
  enterAdmin()
})

$('[data-logout]').addEventListener('click', () => {
  try { sessionStorage.removeItem(AUTH_KEY) } catch (err) {}
  shell.hidden = true
  authBox.hidden = false
  authErr.hidden = true
  authForm.login.focus()
})

$('[data-refresh]').addEventListener('click', async () => {
  store = await fetchStore()
  renderLeads()
  toast('Список заявок обновлён')
})

let authed = false
try { authed = sessionStorage.getItem(AUTH_KEY) === '1' } catch (e) {}
if (authed) enterAdmin()
else authForm.login.focus()
