import { CATEGORY_KEYS, CITY_KEYS } from '@jotia/shared';
import { prisma } from '../../src/lib/db';

await prisma.category.createMany({
  data: CATEGORY_KEYS.map((key) => ({ key })),
  skipDuplicates: true,
});
await prisma.city.createMany({ data: CITY_KEYS.map((key) => ({ key })), skipDuplicates: true });
await prisma.$disconnect();
