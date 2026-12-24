# syntax=docker/dockerfile:1
# One Dockerfile, two images: `--target api` and `--target web`.
# Used by deploy/docker-compose.yml. No secrets are baked in: they come from the environment at run time.

FROM node:26-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
# Installs all workspaces; apps/api's postinstall runs `prisma generate`.
RUN npm ci && npm run build:shared

# ---------- API (NestJS) ----------
FROM build AS api
WORKDIR /app/apps/api
RUN npm run build
ENV NODE_ENV=production
EXPOSE 4000
USER node
CMD ["node", "dist/main.js"]

# ---------- Web (Next.js) ----------
FROM build AS web
WORKDIR /app/apps/web
# Next.js fixes the /api/* rewrite target at build time, so the API address is a build argument.
ARG API_URL=http://api:4000
ENV API_URL=${API_URL} NODE_ENV=production
RUN npm run build && chown -R node:node .next
EXPOSE 3000
USER node
CMD ["npx", "next", "start", "-p", "3000", "-H", "0.0.0.0"]
