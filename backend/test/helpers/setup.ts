import { afterAll, beforeAll } from 'vitest';
import { prisma } from '../../src/lib/db';
import { resetDatabase } from './db';

// Every test FILE starts with an empty database (fixed lists kept).
beforeAll(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});
