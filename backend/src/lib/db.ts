import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { config } from './config';

// One Prisma client for the whole app. Prisma 7 talks to PostgreSQL through the `pg` driver ("adapter").
//
// Time limits on every connection of the APP (migrations use their own connection, without them):
// - statement_timeout 30 s: no single query may run longer.
// - idle_in_transaction_session_timeout 10 s: PostgreSQL kills a transaction that sits idle,
//   so a bug can never keep rows locked forever.
const adapter = new PrismaPg({
  connectionString: config.DATABASE_URL,
  statement_timeout: 30_000,
  idle_in_transaction_session_timeout: 10_000,
});

export const prisma = new PrismaClient({ adapter });
