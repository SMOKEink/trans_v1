// Idempotent seed: runs at EVERY backend start (start.sh). Running it again changes nothing.
// - categories and cities (fixed lists from shared/)
// - the super admins from .env, only if they do not exist yet (an existing password is never reset)
import bcrypt from 'bcrypt';
import { CATEGORY_KEYS, CITY_KEYS } from '@jotia/shared';
import { prisma } from '../src/lib/db';
import { config } from '../src/lib/config';

async function main() {
  await prisma.category.createMany({
    data: CATEGORY_KEYS.map((key) => ({ key })),
    skipDuplicates: true,
  });
  await prisma.city.createMany({
    data: CITY_KEYS.map((key) => ({ key })),
    skipDuplicates: true,
  });

  let passwordHash: string | null = null; // hashed only if at least one super admin is missing
  for (const admin of config.SUPER_ADMINS) {
    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: admin.email }, { username: admin.username }] },
      select: { id: true },
    });
    if (existing) continue;
    passwordHash ??= await bcrypt.hash(config.SUPER_ADMIN_INITIAL_PASSWORD, 12);
    await prisma.user.create({
      data: {
        email: admin.email,
        username: admin.username,
        passwordHash,
        authProvider: 'EMAIL',
        role: 'SUPER_ADMIN',
      },
    });
    console.log(`Seed: super admin "${admin.username}" created`);
  }
  console.log('Seed: done');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
