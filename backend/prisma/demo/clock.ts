import { prisma } from '../../src/lib/db';

// The demo is built in a few seconds, but it must look like a marketplace that lived for weeks.
// Method: while building, we call `mark(daysAgo)` at the start of each "scene". At the end,
// `applyTimeline()` moves every timestamp written during the build (they all lie between the first
// mark and the end) to the matching moment in the past, scene by scene, in a straight line.
// Order is kept everywhere (a message stays after its conversation, a sale after its listing…)
// because the whole thing is one monotonic mapping. This is the ONLY direct write of the demo,
// and it only changes timestamps, never data.

interface Mark {
  real: Date; // when the scene really started
  virtual: Date; // when it pretends to have started
}

// Every timestamp column the build can write. Columns that are not events (Session.expiresAt) are not listed.
const COLUMNS: Record<string, string[]> = {
  User: ['createdAt', 'updatedAt', 'bannedAt', 'deletedAt'],
  Session: ['createdAt'],
  Listing: ['createdAt', 'updatedAt', 'soldAt', 'removedAt'],
  ListingPhoto: ['createdAt'],
  Favorite: ['createdAt'],
  Rating: ['createdAt'],
  Conversation: ['createdAt', 'lastMessageAt'],
  ConversationMember: ['lastReadAt', 'hiddenAt'],
  Message: ['createdAt'],
  Attachment: ['createdAt', 'deletedAt'],
  Friendship: ['createdAt', 'respondedAt'],
  Block: ['createdAt'],
  Report: ['createdAt', 'handledAt'],
  AuditLog: ['createdAt'],
  Notification: ['createdAt', 'updatedAt', 'readAt'],
};

const DAY_MS = 24 * 60 * 60 * 1000;

export class DemoClock {
  private marks: Mark[] = [];

  // A new scene starts now and pretends to be `daysAgo` days old (decimals allowed: 0.5 = 12 h).
  mark(daysAgo: number) {
    this.marks.push({ real: new Date(), virtual: new Date(Date.now() - daysAgo * DAY_MS) });
  }

  // The last scene ends "20 minutes ago" so the newest rows are fresh but not in the future.
  async applyTimeline(): Promise<void> {
    if (this.marks.length === 0) return;
    const end = { real: new Date(Date.now() + 1), virtual: new Date(Date.now() - 20 * 60_000) };
    const points = [...this.marks, end];
    for (let i = 0; i < points.length - 1; i++) {
      const from = points[i]!;
      const to = points[i + 1]!;
      const realSpan = Math.max(to.real.getTime() - from.real.getTime(), 1);
      const factor = Math.max(to.virtual.getTime() - from.virtual.getTime(), 0) / realSpan;
      for (const [table, columns] of Object.entries(COLUMNS)) {
        for (const column of columns) {
          // Names come from the constant above (never from input). Virtual times are all in the
          // past, before the first real mark, so a row is never moved twice.
          await prisma.$executeRawUnsafe(
            `UPDATE "${table}" SET "${column}" = $1::timestamptz + ("${column}" - $2::timestamptz) * $3::float8
             WHERE "${column}" >= $2::timestamptz AND "${column}" < $4::timestamptz`,
            from.virtual,
            from.real,
            factor,
            to.real,
          );
        }
      }
    }
  }
}
