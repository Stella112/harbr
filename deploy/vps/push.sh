#!/usr/bin/env bash
# Copy the HARBR working tree to the VPS (no node_modules, no build output) plus the git-ignored .env over SSH.
#   VPS=user@host bash deploy/vps/push.sh
# Uses the deploy key ~/.ssh/harbr_vps. The .env (testnet demo keys) travels only over SSH and lands mode 600.
set -euo pipefail
: "${VPS:?set VPS=user@host}"
KEY="${HARBR_SSH_KEY:-$HOME/.ssh/harbr_vps}"
SSH="ssh -i $KEY -o StrictHostKeyChecking=accept-new"
cd "$(dirname "$0")/../.."
$SSH "$VPS" 'sudo mkdir -p /opt/harbr && sudo chown "$(id -un)" /opt/harbr'
git ls-files -z --recurse-submodules | tar --null -T - -czf - | $SSH "$VPS" 'tar -xzf - -C /opt/harbr'
$SSH "$VPS" 'umask 077; cat > /opt/harbr/.env' < .env
$SSH "$VPS" 'chmod 600 /opt/harbr/.env && ls -la /opt/harbr | head -5'
echo "pushed to $VPS:/opt/harbr — now: ssh in and run: sudo HARBR_HOST=... HARBR_BASIC_USER=... HARBR_BASIC_PASS=... bash /opt/harbr/deploy/vps/install.sh"
