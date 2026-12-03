import { deletePrivateFile, keepFilesUnlessFails, processChatFile } from '../../lib/files';
import { prisma } from '../../lib/db';
import { notFound } from '../../lib/errors';
import { notify } from '../../lib/notify';
import { transaction } from '../../lib/transaction';
import { sanitizeFileName, toMessageDto } from './dto';
import { createMessageIn, pushToMembers, requireSendable } from './service';

// Chat attachments: "upload = message" in ONE request (design 01 "File upload").
// Order of the work (design 02 §2 "order rule"):
//   1. membership + canSendMessage  → refuse EARLY, before the file is even looked at
//   2. real type + re-encode + write the file to disk  → NO transaction open
//   3. canSendMessage again (the upload may have taken a while: the listing may have been removed)
//   4. short transaction: message + attachment row + lastMessageAt + notification
//   5. if 3 or 4 fails, the file is deleted (keepFilesUnlessFails); push live after the commit

export async function sendAttachment(
  conversationId: string,
  userId: string,
  file: { buffer: Buffer; originalName: string },
) {
  await requireSendable(conversationId, userId); // 1

  const stored = await processChatFile(file.buffer); // 2: 415 if not a JPEG/PNG/WebP/PDF

  return keepFilesUnlessFails('private', [stored], async () => {
    const context = await requireSendable(conversationId, userId); // 3
    return transaction((tx, afterCommit) =>
      createMessageIn(
        tx,
        afterCommit,
        { ...context, conversationId, senderId: userId },
        {
          body: null,
          attachment: {
            storagePath: stored.path,
            previewPath: stored.previewPath,
            mimeType: stored.mime,
            sizeBytes: stored.size,
            originalName: sanitizeFileName(file.originalName),
          },
        },
      ),
    ); // 4
  });
}

// A file the person may download: they are a member of its conversation and it is not deleted.
// Anybody else gets 404 (not 403: we do not even confirm the file exists).
export async function findDownloadable(attachmentId: string, userId: string) {
  const row = await prisma.attachment.findFirst({
    where: {
      id: attachmentId,
      deletedAt: null,
      message: { conversation: { members: { some: { userId } } } },
    },
    select: { storagePath: true, previewPath: true, mimeType: true, originalName: true },
  });
  if (!row) throw notFound();
  return row;
}

// Only the SENDER can delete their file. Order: database row first, then the file on disk.
export async function deleteAttachment(attachmentId: string, userId: string) {
  const row = await prisma.attachment.findFirst({
    where: { id: attachmentId, deletedAt: null, message: { senderId: userId } },
    include: {
      message: {
        select: {
          id: true,
          conversationId: true,
          senderId: true,
          body: true,
          createdAt: true,
          conversation: {
            select: {
              listing: { select: { title: true } },
              members: { select: { userId: true } },
            },
          },
        },
      },
    },
  });
  if (!row) throw notFound();

  const { message } = row;
  const memberIds = message.conversation.members.map((m) => m.userId);

  await transaction(async (tx, afterCommit) => {
    // Conditional update: two simultaneous deletes → only one wins, the other gets 404.
    const result = await tx.attachment.updateMany({
      where: { id: attachmentId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (result.count === 0) throw notFound();
    await notify(tx, afterCommit, {
      userIds: memberIds,
      type: 'CHAT_FILE_DELETED',
      data: {
        conversationId: message.conversationId,
        listingTitle: message.conversation.listing.title,
      },
      actorId: userId, // the sender is never notified about their own action
    });
    const updated = toMessageDto({
      ...message,
      attachment: { ...row, deletedAt: new Date() },
    });
    afterCommit(() => pushToMembers(memberIds, 'message:updated', message.conversationId, updated));
  });

  // The row says "deleted" now; remove the files (never throws, a leftover is only logged).
  await deletePrivateFile(row.storagePath);
  await deletePrivateFile(row.previewPath);
}
