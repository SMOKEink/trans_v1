import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  attachmentQuerySchema,
  idParamsSchema,
  inboxQuerySchema,
  messagesQuerySchema,
  sendMessageSchema,
  startConversationSchema,
} from '@jotia/shared';
import { currentUser, requireUser } from '../../middleware/auth';
import { notFound } from '../../lib/errors';
import { RateLimiter, rateLimit } from '../../lib/rate-limit';
import { config } from '../../lib/config';
import { requireFile, singleUpload, uploadRateLimit } from '../../lib/upload';
import { storedFilePath } from '../../lib/files';
import { validate } from '../../lib/validate';
import * as attachments from './attachments';
import { contentDisposition } from './dto';
import * as service from './service';

// HTTP only: read the request, validate, call the service, send the answer.

// Messages (text and files) per user per minute: RATE_MESSAGE_PER_MIN (30).
export const messageLimiter = new RateLimiter(config.RATE_MESSAGE_PER_MIN);
const messageRateLimit = rateLimit(messageLimiter, (req) => req.user?.id ?? req.ip ?? 'unknown');

// ---------- /api/conversations ----------

export const conversationsRouter = Router();
conversationsRouter.use(requireUser); // guests: 401 on everything

conversationsRouter.post('/', async (req, res) => {
  const { listingId } = validate(startConversationSchema, req.body);
  const { conversation, created } = await service.startConversation(currentUser(req).id, listingId);
  res.status(created ? 201 : 200).json(conversation);
});

conversationsRouter.get('/', async (req, res) => {
  validate(inboxQuerySchema, req.query);
  res.json(await service.listConversations(currentUser(req).id));
});

// Declared before "/:id" so "unread-count" is not taken for an id.
conversationsRouter.get('/unread-count', async (req, res) => {
  res.json({ count: await service.totalUnread(currentUser(req).id) });
});

conversationsRouter.get('/:id', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  res.json(await service.getConversation(id, currentUser(req).id));
});

conversationsRouter.get('/:id/messages', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const query = validate(messagesQuerySchema, req.query);
  res.json(await service.listMessages(id, currentUser(req).id, query));
});

conversationsRouter.post('/:id/messages', messageRateLimit, async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const { body } = validate(sendMessageSchema, req.body);
  res.status(201).json(await service.sendMessage(id, currentUser(req).id, body));
});

conversationsRouter.post('/:id/read', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await service.markRead(id, currentUser(req).id);
  res.status(204).end();
});

conversationsRouter.delete('/:id', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await service.hideConversation(id, currentUser(req).id);
  res.status(204).end();
});

// Upload = message. Order: logged in → membership + canSendMessage (refuse BEFORE reading the
// file) → rate limits → multipart → handler (type check, short transaction).
async function checkMayWrite(req: Request, _res: Response, next: NextFunction) {
  try {
    const { id } = validate(idParamsSchema, req.params);
    await service.requireSendable(id, currentUser(req).id);
    next();
  } catch (error) {
    next(error);
  }
}

conversationsRouter.post(
  '/:id/attachments',
  checkMayWrite,
  uploadRateLimit,
  messageRateLimit,
  singleUpload('file'),
  async (req, res) => {
    const { id } = validate(idParamsSchema, req.params);
    const buffer = requireFile(req, 'file');
    const originalName = req.file?.originalname ?? 'file';
    res
      .status(201)
      .json(await attachments.sendAttachment(id, currentUser(req).id, { buffer, originalName }));
  },
);

// ---------- /api/attachments ----------

export const attachmentsRouter = Router();
attachmentsRouter.use(requireUser);

// The file is read from the PRIVATE folder (nginx does not know it) and sent only to the two
// members. Headers: the browser must trust OUR content type (nosniff) and may never run anything
// from the file (CSP sandbox), even if it were opened as a page.
attachmentsRouter.get('/:id', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const { preview } = validate(attachmentQuerySchema, req.query);
  const file = await attachments.findDownloadable(id, currentUser(req).id);

  const wantsPreview = preview === '1';
  const path = wantsPreview ? file.previewPath : file.storagePath;
  if (!path) throw notFound(); // a PDF has no preview

  const isImage = file.mimeType.startsWith('image/');
  const name = isImage ? file.originalName.replace(/\.[^./\\]*$/, '') + '.webp' : file.originalName;
  res.set({
    'Content-Type': wantsPreview ? 'image/webp' : file.mimeType,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': 'sandbox',
    'Content-Disposition': contentDisposition(name),
    'Cache-Control': 'private, max-age=300',
  });
  // Paths come from the database and lib/files refuses anything outside the private folder.
  res.sendFile(
    storedFilePath('private', path),
    { cacheControl: false, dotfiles: 'allow' },
    (error) => {
      if (error && !res.headersSent)
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } });
    },
  );
});

attachmentsRouter.delete('/:id', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  await attachments.deleteAttachment(id, currentUser(req).id);
  res.status(204).end();
});
