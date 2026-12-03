import { describe, expect, it } from 'vitest';
import { canActOn, canGrantRole } from '../src/lib/rank';
import { transaction } from '../src/lib/transaction';
import { audit } from '../src/lib/audit';
import { prisma } from '../src/lib/db';
import { createUser } from './helpers/factories';

describe('rank rule', () => {
  it('acts only on people strictly below', () => {
    expect(canActOn('MODERATOR', 'USER')).toBe(true);
    expect(canActOn('MODERATOR', 'MODERATOR')).toBe(false);
    expect(canActOn('ADMIN', 'SUPER_ADMIN')).toBe(false);
    expect(canActOn('SUPER_ADMIN', 'SUPER_ADMIN')).toBe(false);
    expect(canActOn('USER', 'USER')).toBe(false);
  });

  it('grants only roles strictly below', () => {
    expect(canGrantRole('ADMIN', 'MODERATOR')).toBe(true);
    expect(canGrantRole('ADMIN', 'ADMIN')).toBe(false);
    expect(canGrantRole('SUPER_ADMIN', 'ADMIN')).toBe(true);
    expect(canGrantRole('MODERATOR', 'USER')).toBe(true);
    expect(canGrantRole('MODERATOR', 'MODERATOR')).toBe(false);
  });
});

describe('audit()', () => {
  it('writes in the caller transaction and disappears with a rollback', async () => {
    const [actor, target] = await Promise.all([createUser(), createUser()]);
    await transaction((tx) =>
      audit(tx, { actorId: actor.id, action: 'TEST', targetUserId: target.id, details: { a: 1 } }),
    );
    await expect(
      transaction(async (tx) => {
        await audit(tx, { actorId: actor.id, action: 'ROLLED_BACK' });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const rows = await prisma.auditLog.findMany({ where: { actorId: actor.id } });
    expect(rows.map((r) => r.action)).toEqual(['TEST']);
    expect(rows[0]!.details).toEqual({ a: 1 });
  });
});
