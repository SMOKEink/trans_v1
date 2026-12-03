import { defineConfig } from 'vitest/config';
import { execSync } from 'node:child_process';

// Integration tests use a REAL PostgreSQL: the throw-away test database (docker-compose.test.yml).
// scripts/test.sh passes its URL; when vitest is run directly we start it here.
const databaseUrl =
  process.env.TEST_DATABASE_URL ??
  execSync('sh ../scripts/test-db.sh', { encoding: 'utf8' }).trim();

// Same environment for the test files AND the global setup (migrations run in this process).
const testEnv: Record<string, string> = {
  NODE_ENV: 'test',
  DATABASE_URL: databaseUrl,
  PUBLIC_URL: 'https://localhost:8443',
  UPLOADS_DIR: 'test-uploads',
  TWO_FACTOR_ENCRYPTION_KEY: '0'.repeat(64),
  SUPER_ADMINS: 'root@jotia.test:root',
  SUPER_ADMIN_INITIAL_PASSWORD: 'test-password-123!',
  // 42 login: fake credentials (the tests start a fake 42 server and set FORTY_TWO_API_URL).
  FORTY_TWO_CLIENT_ID: 'test-client-id',
  FORTY_TWO_CLIENT_SECRET: 'test-client-secret',
  RATE_LOGIN_PAIR_PER_MIN: '5',
  RATE_LOGIN_ACCOUNT_PER_MIN: '30',
  RATE_LOGIN_IP_PER_MIN: '1000',
  RATE_SIGNUP_IP_PER_MIN: '1000',
  RATE_UPLOAD_PER_MIN: '1000',
  RATE_MESSAGE_PER_MIN: '1000',
  RATE_API_KEY_PER_MIN: '60',
};
Object.assign(process.env, testEnv);

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/helpers/global-setup.ts'],
    setupFiles: ['test/helpers/setup.ts'],
    fileParallelism: false, // one file at a time: they share the database
    testTimeout: 20_000,
    hookTimeout: 30_000,
    env: testEnv,
  },
});
