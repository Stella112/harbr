# HARBR on the VPS (change order 8.3)

**Live:** https://56.125.248.192.sslip.io. The host is a shared AWS Ubuntu 24.04 VPS (Maris's "Firstbell" server) that also serves keepflow.site and kittora.xyz. HARBR was added beside those sites without changing their configuration.

| Piece | How it runs |
|---|---|
| Vault | `harbr-vault.service` on 127.0.0.1:8797, store `/opt/harbr/vault-store` (ciphertext only) |
| Relayer | `harbr-relayer.service` on 127.0.0.1:8798. RELAYER key from `/opt/harbr/.env` (mode 600, user `harbr`) |
| Web | `harbr-web.service`: Next.js production server on 127.0.0.1:3210. Demo keys are server-only (`apps/web/.env.local`, mode 600) |
| MCP | `harbr-mcp.service` on 127.0.0.1:8799: the read-only duplicate registry (Streamable HTTP, stateless, 60 requests/min per IP), published at `/mcp` (health `/mcp/health`) |
| Window | `harbr-window.timer` runs every 5 h, calling `POST /v1/window/renew` on the relayer, which opens the window inside its own queue |
| TLS + routing | `/etc/nginx/sites-enabled/harbr` from `nginx-harbr.conf`. Let's Encrypt cert `harbr` via the existing webroot `/var/www/firstbell-acme`, renewed by the existing `firstbell-cert-renew.timer` |
| Access | **Everything is public** (Maris's decision, 1 Dec 2026): the demo, `/api/demo-keys` (testnet demo keys), `/evidence`, `/vault/*`, `/relayer/*`, `/mcp`. The relayer's rate limit and testnet-only funds bound abuse. |

All services use `Restart=always`. Port 8788 was already taken by another app's container on this host, hence 8797/8798.

## Update after a code change

```bash
# from the repo root on your machine (deploy key ~/.ssh/harbr_vps, user ubuntu)
git ls-files -z | tar --null -T - -czf - | ssh -i ~/.ssh/harbr_vps ubuntu@56.125.248.192 'sudo tar -xzf - -C /opt/harbr && sudo chown -R harbr:harbr /opt/harbr'
ssh -i ~/.ssh/harbr_vps ubuntu@56.125.248.192 'cd /opt/harbr && sudo -u harbr bash -c "cd apps/web && node node_modules/next/dist/bin/next build" && sudo -u harbr bash -c "cd apps/mcp && node_modules/.bin/tsc -p ." && sudo systemctl restart harbr-vault harbr-relayer harbr-web harbr-mcp'
```

Run only **one** relayer per RELAYER key: a second one on another machine would race the same nonces.

`install.sh` and `Caddyfile` are the template for a fresh, single-purpose server. On this shared host nginx is used instead.
