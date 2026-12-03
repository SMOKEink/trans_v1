// `make demo`: loads the demo dataset (design 03 A5). Run inside the backend container:
//   node --import tsx prisma/demo.ts
// Refuses (exit 1) when the database is not empty. The building work is in prisma/demo/build.ts.
import { prisma } from '../src/lib/db';
import { ACCOUNTS, DEMO_PASSWORD } from './demo/accounts';
import { buildDemo, DemoNotEmptyError } from './demo/build';

async function main() {
  console.log('Loading the demo dataset (through the services)…');
  const summary = await buildDemo({ log: (message) => console.log(message) });

  console.log('\nDone in', summary.seconds, 's. What was created:');
  for (const [name, count] of Object.entries(summary.counts)) {
    console.log(`  ${name.padEnd(28)} ${count}`);
  }
  console.log(
    summary.realPhotos > 0
      ? `\nPhotos: ${summary.realPhotos} real photos from infra/demo/photos/ (used in turn).`
      : '\nPhotos: generated placeholders (add real photos to infra/demo/photos/, see its README).',
  );

  console.log(
    `\nDemo accounts (login with the email "<username>@demo.ma"), password: ${DEMO_PASSWORD}`,
  );
  for (const account of ACCOUNTS) {
    console.log(`  ${account.username.padEnd(14)} ${account.role.padEnd(10)} ${account.note}`);
  }
  console.log('  super admins: see SUPER_ADMIN_INITIAL_PASSWORD in your .env');
}

main()
  .catch((error) => {
    if (error instanceof DemoNotEmptyError) console.error(`\n${error.message}`);
    else console.error('Demo failed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
