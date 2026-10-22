#!/usr/bin/env bash
# Wrapper around docker compose for the ECS deployment (deploy/docker/docker-compose.prod.yml + .env.prod).
#
#   bash deploy/scripts/prod.sh up -d --build        build and start everything (first run takes 15-30 minutes)
#   bash deploy/scripts/prod.sh ps                   what is running
#   bash deploy/scripts/prod.sh logs -f backend-java follow the Java backend's log
#   bash deploy/scripts/prod.sh restart backend-java
#   bash deploy/scripts/prod.sh down                 stop and remove the containers (volumes and RDS / DCS data stay)
#
# Guide: docs/MyoGuard_ECS_RDS_DCS部署说明.md
set -euo pipefail
cd "$(dirname "$0")/../.."

ENV_FILE=deploy/docker/.env.prod
if [ ! -f "$ENV_FILE" ]; then
    echo "Missing $ENV_FILE. Copy deploy/docker/.env.prod.example to it and fill it in." >&2
    exit 1
fi

exec docker compose -f deploy/docker/docker-compose.prod.yml --env-file "$ENV_FILE" "$@"
