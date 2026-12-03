import { z } from 'zod';

// Every setting the backend needs, read ONCE from the environment and checked with Zod.
// If something is missing or wrong, the app refuses to start with a clear message
// (better than crashing later in the middle of a request).

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
const perMinute = (fallback: number) => z.coerce.number().int().positive().default(fallback);

// "email:username,email:username" → [{ email, username }]
const superAdmins = z
  .string()
  .min(1)
  .transform((raw, ctx) => {
    const list = raw.split(',').map((entry) => entry.trim());
    const result: { email: string; username: string }[] = [];
    for (const entry of list) {
      const [email, username] = entry.split(':');
      if (!email || !username || !email.includes('@')) {
        ctx.addIssue({ code: 'custom', message: `bad entry "${entry}" (expected email:username)` });
        return z.NEVER;
      }
      result.push({ email: email.toLowerCase(), username: username.toLowerCase() });
    }
    return result;
  });

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  METRICS_PORT: z.coerce.number().int().default(9100),
  DATABASE_URL: z.string().startsWith('postgresql://'),
  PUBLIC_URL: z.url(),
  HSTS_ENABLED: bool.default(false),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  UPLOADS_DIR: z.string().default('uploads'),
  // Written by the backup container after each successful backup (read by GET /api/status).
  BACKUP_STATUS_FILE: z.string().default('backups/last-success.json'),
  TWO_FACTOR_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-f]{64}$/, 'must be 32 random bytes written as 64 hex characters'),
  FORTY_TWO_CLIENT_ID: z.string().default(''),
  FORTY_TWO_CLIENT_SECRET: z.string().default(''),
  // Where 42's OAuth server lives. Only tests change it (they point to a fake server).
  FORTY_TWO_API_URL: z.url().default('https://api.intra.42.fr'),
  SUPER_ADMINS: superAdmins,
  SUPER_ADMIN_INITIAL_PASSWORD: z
    .string()
    .min(12, 'must be at least 12 characters')
    .regex(/[^\p{L}\p{N}]/u, 'must contain a special character'),
  // Rate limits (requests per minute). Tests set their own values.
  RATE_LOGIN_PAIR_PER_MIN: perMinute(5),
  RATE_LOGIN_ACCOUNT_PER_MIN: perMinute(30),
  RATE_LOGIN_IP_PER_MIN: perMinute(300),
  RATE_SIGNUP_IP_PER_MIN: perMinute(60),
  RATE_UPLOAD_PER_MIN: perMinute(30),
  RATE_MESSAGE_PER_MIN: perMinute(30),
  RATE_API_KEY_PER_MIN: perMinute(60),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    // Never print the values themselves: they may be secrets.
    throw new Error(`Invalid configuration (.env):\n${problems}`);
  }
  return result.data;
}

export const config = loadConfig();
