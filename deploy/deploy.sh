#!/usr/bin/env bash
# Build and start the app on the shared Hetzner box, then publish our site
# file to the shared Caddy. Same arrangement as timprijatelji's deploy.
#
#   ./deploy/deploy.sh
set -euo pipefail

DOMAIN=${DOMAIN:-filipimaja.com}
BOX=${BOX:-159.69.87.210}
SSH=(ssh "root@${BOX}")
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP=/opt/vjencanje

echo "--> tests"
( cd "$ROOT" && npm test >/dev/null 2>&1 ) || { echo "tests fail; not deploying" >&2; exit 1; }

echo "--> syncing source (the box's data/ and db/ are never touched)"
"${SSH[@]}" "install -d ${APP}"
rsync -az --delete \
  --exclude '.git/' --exclude 'data/' --exclude 'deploy/' --exclude 'node_modules/' --exclude '.env' \
  "$ROOT"/ "root@${BOX}:${APP}/src/"
scp -q "$ROOT/deploy/Dockerfile" "root@${BOX}:${APP}/src/Dockerfile"
scp -q "$ROOT/deploy/docker-compose.yml" "root@${BOX}:${APP}/docker-compose.yml"

echo "--> secrets (.env is created once with generated values, never overwritten)"
"${SSH[@]}" "test -f ${APP}/.env || { umask 077; printf 'DB_PASSWORD=%s\nADMIN_KEY=%s\nSMTP_URL=\nMAIL_TO=\nMAIL_FROM=\n' \"\$(openssl rand -hex 16)\" \"\$(openssl rand -hex 12)\" > ${APP}/.env; }"
"${SSH[@]}" "install -d -o 1000 -g 1000 ${APP}/data"

echo "--> build and start"
"${SSH[@]}" "cd ${APP} && docker compose build app && docker compose up -d"

echo "--> nightly backup (cron.d, not root's crontab — ruum-cars rewrites that)"
scp -q "$ROOT/deploy/backup.sh" "root@${BOX}:/usr/local/bin/vjencanje-backup"
"${SSH[@]}" "chmod 755 /usr/local/bin/vjencanje-backup && printf '%s\n' '35 3 * * * root /usr/local/bin/vjencanje-backup >> /var/log/vjencanje-backup.log 2>&1' > /etc/cron.d/vjencanje-backup"

echo "--> smoke test (inside the container, before the proxy is involved)"
CODE=down
for _ in 1 2 3 4 5 6 7 8 9 10; do
  sleep 3
  CODE=$("${SSH[@]}" "docker exec vjencanje-app-1 node -e \
    \"fetch('http://127.0.0.1:4173/').then(r=>console.log(r.status)).catch(()=>console.log('down'))\"" || echo down)
  [ "$CODE" = "200" ] && break
done
if [ "$CODE" != "200" ]; then
  echo "app answered '${CODE}', not 200. Logs:" >&2
  "${SSH[@]}" "cd ${APP} && docker compose logs --tail 40" >&2
  exit 1
fi
echo "    200 OK"

# Only now the proxy, and only if DNS already points here: Caddy asks Let's
# Encrypt for a certificate the moment the site file appears, and a failed
# challenge puts it in a backoff that looks like a broken site.
echo "--> DNS check for ${DOMAIN}"
APEX=$(dig +short "$DOMAIN" A | tail -1)
if [ "$APEX" != "$BOX" ]; then
  cat <<EOF

    ${DOMAIN} -> '${APEX:-nothing}', and it needs to be ${BOX}.

    The app is running and healthy, but the site file is NOT published yet:
    Caddy would fail the ACME challenge and back off, which looks exactly like
    a broken site for the next while.

    At Spaceship, Advanced DNS -> DNS records:
      A  @  ${BOX}
    and delete any existing A records on @ first, or DNS will round-robin
    between the old target and this box.

    Then re-run this script. Everything above is idempotent.
EOF
  exit 0
fi

echo "--> publishing the site file and reloading the shared proxy"
scp -q "$ROOT/deploy/vjencanje.caddy" "root@${BOX}:/opt/caddy-sites/conf.d/vjencanje.caddy"
# Validate before reload, always: a mistake fails here and leaves the running
# config serving kvadrat.ai, menyu.hr and timprijatelji.com untouched.
"${SSH[@]}" "docker exec ruum-cars-caddy-1 caddy validate --config /etc/caddy/sites/Caddyfile --adapter caddyfile \
  && docker exec ruum-cars-caddy-1 caddy reload --config /etc/caddy/sites/Caddyfile --adapter caddyfile"

echo "--> https (the first request may wait a few seconds for the certificate)"
sleep 5
curl -sS -o /dev/null -w "    https://${DOMAIN}/ -> %{http_code}\n" "https://${DOMAIN}/" || true
