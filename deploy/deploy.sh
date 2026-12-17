#!/usr/bin/env bash
# Выкладка сайта на сервер СервисКлимат:
#   bash deploy/deploy.sh          — собрать dist и выложить в /opt/dachnikoff-v2 (https://dachnikoff.gommgo.ru)
#   bash deploy/deploy.sh --check  — только проверить статус
set -euo pipefail

HOST="${DEPLOY_HOST:-servisklimat}"
REMOTE=/opt/dachnikoff-v2
URL="${SITE_URL:-https://dachnikoff.gommgo.ru}"
cd "$(dirname "$0")/.."
step() { printf '\n==> %s\n' "$*"; }

check() {
  ssh "$HOST" "cd $REMOTE 2>/dev/null && docker compose ps --format '{{.Service}}: {{.Status}}' || echo 'ещё не развёрнут'"
  for path in / /admin/ /api/health /robots.txt /img/cut/kd183.webp /img/renders/kd183.jpg; do
    echo "$(curl -sk -o /dev/null -w '%{http_code}' -m 30 "$URL$path" || true)  $URL$path"
  done
}
if [[ "${1:-}" == "--check" ]]; then check; exit 0; fi

step "Собираю"
pnpm -s build
tar -czf deploy/dist.tar.gz -C dist .
du -h deploy/dist.tar.gz | cut -f1 | sed 's/^/архив: /'

step "Заливаю"
ssh "$HOST" "mkdir -p $REMOTE/data $REMOTE/uploads"
scp -q deploy/docker-compose.yml deploy/nginx.conf deploy/api-server.mjs deploy/dist.tar.gz "$HOST:$REMOTE/"
scp -q deploy/traefik-dachnikoff.yml "$HOST:/opt/traefik/dynamic/dachnikoff.yml"
ssh "$HOST" "chmod 644 /opt/traefik/dynamic/dachnikoff.yml"
if ! ssh "$HOST" "[ -f $REMOTE/data/store.json ]"; then
  scp -q src/data/store.json "$HOST:$REMOTE/data/store.json"
fi
# новая папка рядом и быстрая подмена — сайт не остаётся пустым во время распаковки
ssh "$HOST" "cd $REMOTE && chmod 644 docker-compose.yml nginx.conf api-server.mjs && \
  mkdir -p dist.new && tar -xzf dist.tar.gz -C dist.new && rm dist.tar.gz && chmod -R a+rX dist.new && \
  if [ -d dist ]; then mv dist dist.old; fi && mv dist.new dist && rm -rf dist.old"
rm -f deploy/dist.tar.gz

step "Запускаю"
ssh "$HOST" "cd $REMOTE && docker compose up -d --force-recreate"  # пересоздаём: bind-том держит старую (удалённую) папку dist

step "Проверяю"
sleep 2
check
