# Stage 1: build the React app with Node.
FROM node:24.17.0-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace @jotia/frontend
COPY shared/ shared/
COPY frontend/ frontend/
RUN npm run build --workspace @jotia/frontend

# Stage 2: the final image only holds nginx + the built files (no Node, no source code).
FROM nginx:1.30.8-alpine
RUN apk add --no-cache openssl curl
COPY infra/nginx/nginx.conf /etc/nginx/nginx.conf
COPY infra/nginx/snippets/ /etc/nginx/snippets/
COPY infra/nginx/generate-cert.sh /docker-entrypoint.d/05-generate-cert.sh
RUN chmod +x /docker-entrypoint.d/05-generate-cert.sh && rm -f /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 8443
HEALTHCHECK --interval=5s --timeout=3s --retries=10 \
  CMD curl -fsk -o /dev/null https://localhost:8443/ || exit 1
