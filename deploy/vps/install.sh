#!/usr/bin/env bash
# HARBR VPS install (change order 8.3). Run as root on Debian/Ubuntu. Idempotent.
#   HARBR_HOST=<ip>.sslip.io HARBR_BASIC_USER=judge HARBR_BASIC_PASS=... bash install.sh
# Expects the source tree already copied to /opt/harbr (deploy/vps/push.sh) with /opt/harbr/.env (mode 600).
# Testnet only. The basic-auth password is never written to disk in clear (Caddy stores a bcrypt hash).
set -euo pipefail
: "${HARBR_HOST:?set HARBR_HOST}" "${HARBR_BASIC_USER:?set HARBR_BASIC_USER}" "${HARBR_BASIC_PASS:?set HARBR_BASIC_PASS}"

apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https git

# Node.js 22 LTS (NodeSource) and pnpm via corepack
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y -qq nodejs
fi
corepack enable
corepack prepare pnpm@10 --activate

# Caddy (official apt repo)
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -qq && apt-get install -y -qq caddy
fi

id harbr >/dev/null 2>&1 || useradd --system --home /opt/harbr --shell /usr/sbin/nologin harbr
mkdir -p /opt/harbr/vault-store
chown -R harbr:harbr /opt/harbr
chmod 600 /opt/harbr/.env

cd /opt/harbr
sudo -u harbr -H bash -c 'cd /opt/harbr && corepack pnpm install --frozen-lockfile && corepack pnpm -r --filter "./packages/*" build'
sudo -u harbr -H bash -c "cd /opt/harbr && node_modules/.bin/tsx scripts/web-env.ts --relayer=https://${HARBR_HOST}/relayer --vault=https://${HARBR_HOST}/vault --hosts=${HARBR_HOST}"
chmod 600 /opt/harbr/apps/web/.env.local
sudo -u harbr -H bash -c 'cd /opt/harbr/apps/web && ../../node_modules/.bin/next build'

HASH=$(caddy hash-password --plaintext "$HARBR_BASIC_PASS")
mkdir -p /etc/systemd/system/caddy.service.d
cat > /etc/systemd/system/caddy.service.d/harbr.conf <<EOF
[Service]
Environment=HARBR_HOST=${HARBR_HOST}
Environment=HARBR_BASIC_USER=${HARBR_BASIC_USER}
Environment=HARBR_BASIC_HASH=${HASH}
EOF
cp deploy/vps/Caddyfile /etc/caddy/Caddyfile
cp deploy/vps/harbr-*.service deploy/vps/harbr-window.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now harbr-vault harbr-relayer harbr-web harbr-mcp harbr-window.timer
systemctl restart caddy
sleep 5
systemctl --no-pager --lines=0 status harbr-vault harbr-relayer harbr-web caddy | grep -E "●|Active:"
curl -fsS "https://${HARBR_HOST}/relayer/health" && echo
curl -fsS "https://${HARBR_HOST}/vault/health" && echo
echo "HARBR is up: https://${HARBR_HOST}/ (basic auth: ${HARBR_BASIC_USER}) · public evidence: https://${HARBR_HOST}/evidence"
