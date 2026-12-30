# syntax=docker/dockerfile:1
FROM node:24.13.0-bookworm-slim AS build
WORKDIR /srv
COPY package*.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit
COPY frontend frontend
RUN npm run build
FROM nginx:1.27-alpine AS runtime
WORKDIR /usr/share/nginx/html
RUN sed -i -e "s|^pid .*|pid /tmp/nginx.pid;|" -e "/^user /d" /etc/nginx/nginx.conf && chown -R nginx:nginx /var/cache/nginx
COPY --link --from=build /srv/frontend/dist /usr/share/nginx/html
COPY infra/nginx/default.conf /etc/nginx/conf.d/default.conf
LABEL org.opencontainers.image.source="https://github.com/dinhvietdung3003thd-a11y/nnkb_aroma_coffee"
USER nginx
ENTRYPOINT ["nginx","-g","daemon off;"]
