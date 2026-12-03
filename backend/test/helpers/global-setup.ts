import { execSync } from 'node:child_process';

// Runs once before all test files: brings the test database schema up to date
// and loads the fixed lists (categories, cities).
export default function setup() {
  const env = { ...process.env };
  execSync('npx prisma migrate deploy', { stdio: 'pipe', env });
  execSync('npx tsx test/helpers/seed-lists.ts', { stdio: 'pipe', env });
}
