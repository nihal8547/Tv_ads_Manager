# syntax=docker/dockerfile:1
# Two images from one file: "web" is the Next.js app, "service" is the Node service that
# prepares files and feeds the TVs. The service image also runs the database migrations.

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
# Where the web app finds the service inside Docker. Fixed when the app is built.
ENV SERVICE_URL=http://service:4000
RUN npm run build

FROM base AS service-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM base AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["node", "-e", "fetch('http://127.0.0.1:3000/manifest.webmanifest').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server.js"]

FROM base AS service
# ffmpeg prepares videos, heif-convert reads HEIC photos, tini stops ffmpeg cleanly.
# Newer systems ship the HEIC decoder as a package of its own; older ones have it built in.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg libheif-examples tini $(apt-cache search --names-only '^libheif-plugin-libde265$' | cut -d' ' -f1) \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production SERVICE_PORT=4000 MEDIA_DIR=/data/media TV_DIR=/app/service/tv
COPY --from=service-deps /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/service/tv ./service/tv
RUN mkdir -p /data/media && chown -R node:node /data
USER node
VOLUME /data/media
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["node", "-e", "fetch('http://127.0.0.1:4000/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["tini", "--"]
CMD ["node", "--enable-source-maps", "dist/service.js"]
