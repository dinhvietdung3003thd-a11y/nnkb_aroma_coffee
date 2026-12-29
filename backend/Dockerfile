FROM node:24.13.0-bookworm-slim
WORKDIR /srv
COPY package*.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace backend --omit=dev --ignore-scripts --no-audit
COPY backend backend
USER node
CMD ["node","backend/src/server.js"]
