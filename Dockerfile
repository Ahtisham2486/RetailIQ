FROM node:22-alpine AS build

WORKDIR /app
COPY frontend/package*.json ./
RUN apk upgrade --no-cache && npm install --global npm@12.2.2
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM nginx:alpine-slim
RUN apk upgrade --no-cache
ENV PORT=80 \
    BACKEND_URL=https://koshur-retailiq-api.onrender.com \
    BACKEND_HOST=koshur-retailiq-api.onrender.com \
    NGINX_ENVSUBST_FILTER="^(PORT|BACKEND_URL|BACKEND_HOST)$"
COPY frontend/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-80}/healthz" || exit 1
