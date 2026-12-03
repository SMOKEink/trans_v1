import { prisma } from '../../src/lib/db';
import { createSession, SESSION_COOKIE } from '../../src/lib/sessions';
import type { Role } from '@jotia/shared';

// Quick ways to create test data directly in the database.
let counter = 0;
export const TEST_PASSWORD = 'password-123!';

export async function createUser(overrides: { role?: Role; username?: string } = {}) {
  counter += 1;
  const username = overrides.username ?? `user${counter}_${Date.now() % 100000}`;
  return prisma.user.create({
    data: {
      username,
      email: `${username}@test.ma`,
      // bcrypt hash of "password-123!" (cost 4: tests stay fast)
      passwordHash: '$2b$04$Eny8S2MheJTlOargBl3M3eJSsh11s1X1ulgamGOW4kX.E5yqlajMO',
      authProvider: 'EMAIL',
      role: overrides.role ?? 'USER',
    },
  });
}

// A user + a valid session; returns the Cookie header to send.
export async function loggedInUser(overrides: { role?: Role; username?: string } = {}) {
  const user = await createUser(overrides);
  const { token, session } = await createSession(user.id, { userAgent: 'vitest' });
  return { user, session, cookie: `${SESSION_COOKIE}=${token}` };
}
