# Сайт СК «Дачникофф»

Статический сайт + встроенная админка и лёгкий JSON API для заявок и редактирования каталога.
Стенд: `https://dachnikoff.gommgo.ru/` (резервный порт `https://62.173.152.236:8445/`).

## Структура

- `index.html`, `src/main.js`, `src/style.css` — публичный сайт (Vite).
- `admin/index.html`, `src/admin.js`, `src/admin.css` — админка (`/admin/`).
- `src/data/store.json` — исходные данные проектов, комплектаций и галереи.
- `public/` — графика, логотипы, фото, рендеры, планировки, `robots.txt`, `sitemap.xml`.
- `deploy/` — `docker-compose.yml`, `nginx.conf`, `api-server.mjs` и скрипт выкладки `deploy.sh`.
- `site-handoff/` — материалы передачи, ТЗ и дизайн-макеты.

## Локальная разработка

Требуется Node.js 22+ и `pnpm`.

```bash
pnpm install
pnpm dev
```

Dev-сервер поднимается на `http://127.0.0.1:5180/` (админка — `/admin/`). В `vite.config.js` встроен dev API (`/api/data`, `/api/leads`, `/api/upload`), пишущий в `src/data/store.json` и `public/img/uploads/`.

## Сборка и деплой

```bash
pnpm build                # сборка в dist/
bash deploy/deploy.sh     # сборка и выкладка на сервер
bash deploy/deploy.sh --check
```
