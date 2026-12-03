# Backend image: Node 24 LTS on Debian "slim" (glibc → bcrypt and sharp install reliably).
FROM node:24.17.0-slim

WORKDIR /app
ENV NODE_ENV=production
# openssl: Prisma checks the system's libssl version (avoids a warning at `prisma generate`).
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

# 1. Install dependencies first (cached as long as package files do not change).
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace @jotia/backend --omit=dev && npm cache clean --force

# 2. Copy the source code.
COPY shared/ shared/
COPY backend/ backend/

# 3. Generate the Prisma client when the schema exists (from T02 on).
RUN if [ -f backend/prisma/schema.prisma ]; then cd backend && npx prisma generate; fi

# 4. Folder for uploaded files (a Docker volume is mounted here), owned by the unprivileged user.
RUN mkdir -p /app/backend/uploads && chown -R node:node /app/backend/uploads
USER node

EXPOSE 3000
HEALTHCHECK --interval=5s --timeout=3s --start-period=60s --retries=10 \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["sh", "/app/backend/start.sh"]
