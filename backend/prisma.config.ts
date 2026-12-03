// Prisma CLI configuration (Prisma 7). The database URL comes from the environment:
// docker-compose.yml builds it; tests and `make check` set it for their own database.
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
});
