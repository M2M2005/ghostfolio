#!/usr/bin/env bash
# bourse-custom — suit la mise en ligne du dernier commit poussé.
# La VM reconstruit et met en ligne toute seule ce qui arrive sur bourse-custom (dépôt bank,
# docker/mise-a-jour/ghostfolio.sh) : il suffit de pousser. Ce script attend seulement le résultat.
# Usage : scripts/bourse-build-image.sh
set -euo pipefail
VM="${BOURSE_VM:-cyprien@162.38.112.138}"
cd "$(dirname "$0")/.."
git fetch -q origin bourse-custom
commit=$(git rev-parse --short=10 origin/bourse-custom)
echo "→ attente de la mise en ligne de $(git log --oneline -1 origin/bourse-custom)"
while true; do
  etat=$(ssh -o ConnectTimeout=10 "$VM" "cd ~/bank && grep ^GHOSTFOLIO_TAG .env; cat data/ghostfolio-echec 2>/dev/null || true; docker compose ps ghostfolio --format '{{.Status}}'") || { echo "VM injoignable (VPN ?)"; exit 1; }
  case "$etat" in
    *"-$commit"*"(healthy)"*) echo "→ en ligne : $commit"; exit 0 ;;
    *"$commit"*) [[ "$etat" == *"-$commit"* ]] || { echo "→ échec : voir ~/bank/logs/ghostfolio-build.log sur la VM"; exit 1; } ;;
  esac
  sleep 20
done
