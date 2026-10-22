#!/usr/bin/env bash
# Deploy step of the CodeArts pipeline (CodeArts Deploy → 主机部署 → 执行 shell 命令), run on the ECS:
#
#   bash /root/myoguard/deploy/scripts/codearts-release.sh /root/release/myoguard.tar.gz
#
# The build job packs the repository into myoguard.tar.gz; the deploy job copies it to the ECS (/root/release/)
# and runs this script, so the ECS never needs git or repository credentials. The script swaps the code in
# /root/myoguard (keeping deploy/docker/.env.prod), then rebuilds, restarts and waits until healthy
# (deploy/scripts/codearts-deploy.sh). Exits non-zero when anything fails, so the pipeline run turns red.
set -euo pipefail

PKG="${1:-/root/release/myoguard.tar.gz}"
APP=/root/myoguard
ENV_FILE=deploy/docker/.env.prod

[ -f "$PKG" ] || { echo "package not found: $PKG" >&2; exit 1; }
[ -f "$APP/$ENV_FILE" ] || { echo "missing $APP/$ENV_FILE (fill it in once by hand, see docs/MyoGuard_ECS_RDS_DCS部署说明.md)" >&2; exit 1; }

echo "== $(date '+%F %T') release $(basename "$PKG") ($(du -h "$PKG" | cut -f1))"
rm -rf "$APP.new" && mkdir -p "$APP.new"
tar -xzf "$PKG" -C "$APP.new"
# the package may contain the files directly or one top-level folder
if [ ! -f "$APP.new/deploy/scripts/prod.sh" ] && [ "$(ls -A "$APP.new" | wc -l)" = "1" ]; then
    inner="$APP.new/$(ls -A "$APP.new")"; mv "$inner" "$APP.new.x" && rmdir "$APP.new" && mv "$APP.new.x" "$APP.new"
fi
[ -f "$APP.new/deploy/scripts/prod.sh" ] || { echo "package does not look like the MyoGuard repository" >&2; exit 1; }

cp "$APP/$ENV_FILE" "$APP.new/$ENV_FILE" && chmod 600 "$APP.new/$ENV_FILE"
rm -rf "$APP.old" && mv "$APP" "$APP.old" && mv "$APP.new" "$APP"
echo "code swapped (previous version kept in $APP.old)"

# Windows checkouts may carry CRLF; the scripts must be LF to run
find "$APP/deploy/scripts" -name '*.sh' -exec sed -i 's/\x0D$//' {} +

cd "$APP"
bash deploy/scripts/codearts-deploy.sh
