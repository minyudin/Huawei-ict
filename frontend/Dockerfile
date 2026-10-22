# Next.js production image. Build context: frontend/  (see deploy/docker/docker-compose.prod.yml)
#
# NEXT_PUBLIC_* values are inlined into the browser bundle at build time, so they are build args, not runtime env.
# Behind the Nginx gateway the browser talks to the same origin: /api/v1 and /ws (wss:// is chosen automatically on https).
#
# NOTE: the HarmonyOS Sans SC font files are not in the repository (commercial licence, see public/fonts/README.md). Put them in
# frontend/public/fonts/ before building to use them; without them the landing page falls back to system fonts.

FROM node:20-alpine AS deps
WORKDIR /app
ARG NPM_REGISTRY=https://registry.npmjs.org
COPY package.json package-lock.json ./
# npm ci downloads from the "resolved" URLs pinned in package-lock.json (they point at registry.npmmirror.com) and
# ignores the configured registry, so point them at NPM_REGISTRY first. Same path layout on every npm registry.
RUN REG="${NPM_REGISTRY%/}/" \
    && sed -i -E "s#\"resolved\": \"https://registry\.(npmmirror\.com|npmjs\.org)/#\"resolved\": \"${REG}#g" package-lock.json \
    && npm config set registry "$REG" \
    && npm ci --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG NEXT_PUBLIC_API_BASE=/api/v1
ARG NEXT_PUBLIC_WS_BASE=/ws
ARG NEXT_PUBLIC_DEMO_ACCOUNTS=user,researcher
ENV NEXT_PUBLIC_API_BASE=$NEXT_PUBLIC_API_BASE \
    NEXT_PUBLIC_WS_BASE=$NEXT_PUBLIC_WS_BASE \
    NEXT_PUBLIC_DEMO_ACCOUNTS=$NEXT_PUBLIC_DEMO_ACCOUNTS \
    NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1
# "prebuild" compiles the landing-page stylesheet (src/styles/site.css) before next build
RUN npm run build

FROM node:20-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
EXPOSE 3000
CMD ["node", "server.js"]
