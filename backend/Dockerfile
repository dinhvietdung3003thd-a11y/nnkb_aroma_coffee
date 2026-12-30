# syntax=docker/dockerfile:1
FROM node:24.13.0-bookworm-slim AS runtime
WORKDIR /srv
COPY package*.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN --mount=type=cache,target=/root/.npm npm ci --workspace backend --omit=dev --ignore-scripts --no-audit
COPY backend backend
RUN mkdir /srv/storage /invoices && chown node:node /srv/storage /invoices
USER node
CMD ["node","backend/src/server.js"]
LABEL org.opencontainers.image.source="https://github.com/dinhvietdung3003thd-a11y/nnkb_aroma_coffee"
