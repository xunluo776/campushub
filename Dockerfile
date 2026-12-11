# Production image for CampusHub: one container runs the Express API and also serves the
# built React app, so the whole system is one service on one URL (used by
# docker-compose.yml and by Render). Secrets are NOT baked in, they come from env vars.

# ---- build stage: compile the API (tsc) and the client (vite) ----
FROM node:24-alpine AS build
WORKDIR /app

# mongodb-memory-server (tests only) would download a MongoDB binary on install, skip it
ENV MONGOMS_DISABLE_POSTINSTALL=1

COPY package.json package-lock.json ./
RUN npm ci
COPY client/package.json client/package-lock.json ./client/
RUN npm ci --prefix client

COPY tsconfig.json tsconfig.build.json ./
COPY shared ./shared
COPY src ./src
COPY client ./client
RUN npm run build && npm run build --prefix client

# ---- runtime stage: only production dependencies and the compiled output ----
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY --from=build /app/client/dist ./client-dist
ENV CLIENT_DIST_DIR=/app/client-dist

# don't run as root
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- "http://localhost:${PORT:-3000}/api/v1/health" > /dev/null || exit 1

CMD ["node", "dist/src/server.js"]
