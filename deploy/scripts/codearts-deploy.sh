#!/usr/bin/env bash
# Deploy step for a CodeArts Pipeline (部署 → 主机部署 → 执行 shell 命令), run on the ECS in the repository directory:
#
#   bash deploy/scripts/codearts-deploy.sh            # pull main, rebuild, restart, wait until healthy
#   BRANCH=dev bash deploy/scripts/codearts-deploy.sh
#
# Exits non-zero when the stack does not become healthy, so the pipeline run turns red.
# Prerequisites on the ECS: Docker, the repository cloned, deploy/docker/.env.prod filled in
# (docs/MyoGuard_ECS_RDS_DCS部署说明.md).
set -euo pipefail
cd "$(dirname "$0")/../.."

BRANCH="${BRANCH:-main}"
HEALTH_URL="${HEALTH_URL:-http://localhost/api/v1/system/health}"
WAIT_SECONDS="${WAIT_SECONDS:-300}"

echo "== $(date '+%F %T') deploy $BRANCH"
if [ -d .git ]; then
    git fetch --quiet origin "$BRANCH"
    git checkout --quiet "$BRANCH"
    git reset --quiet --hard "origin/$BRANCH"
    echo "commit: $(git log -1 --format='%h %s')"
else
    echo "not a git checkout: deploying the files as they are (uploaded artifact)"
fi

bash deploy/scripts/prod.sh up -d --build --remove-orphans

echo "== waiting for $HEALTH_URL (up to ${WAIT_SECONDS}s)"
deadline=$(( $(date +%s) + WAIT_SECONDS ))
body=""
while [ "$(date +%s)" -lt "$deadline" ]; do
    body="$(curl -fsS --max-time 5 "$HEALTH_URL" 2>/dev/null || true)"
    # healthy when every dependency reports UP
    if [ -n "$body" ] && ! echo "$body" | grep -q '"DOWN"' && echo "$body" | grep -q '"mysql":"UP"'; then
        echo "healthy: $body"
        docker image prune -f >/dev/null 2>&1 || true
        exit 0
    fi
    sleep 5
done

echo "NOT healthy after ${WAIT_SECONDS}s. Last answer: ${body:-none}" >&2
bash deploy/scripts/prod.sh ps >&2 || true
bash deploy/scripts/prod.sh logs --tail 80 backend-java >&2 || true
exit 1
