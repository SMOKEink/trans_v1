import { Router } from 'express';
import { accountRouter } from './modules/account/routes';
import { adminRouter } from './modules/admin/routes';
import { authRouter } from './modules/auth/routes';
import { oauth42Router } from './modules/oauth42/routes';
import { apiKeysRouter } from './modules/api-keys/routes';
import { attachmentsRouter, conversationsRouter } from './modules/chat/routes';
import { notificationsRouter } from './modules/notifications/routes';
import { listingsRouter, meListingsRouter } from './modules/listings/routes';
import { moderationRouter } from './modules/moderation/routes';
import { listingRatingRouter, userRatingsRouter } from './modules/ratings/routes';
import { reportsRouter } from './modules/reports/routes';
import { statusRouter } from './modules/status/routes';
import { usersRouter } from './modules/users/routes';
import { adminTwoFactorRouter, twoFactorRouter } from './modules/two-factor/routes';
import { blocksRouter, friendsRouter } from './modules/social/routes';

// Every feature router is registered here, under /api (small additive changes only).
export const apiRouter = Router();

// /auth/42/* is the 42 login (written by hand); the password routes are in authRouter.
apiRouter.use('/auth/42', oauth42Router);
apiRouter.use('/auth', authRouter);
// Ratings (F16): registered before the users / listings routers so their paths are not shadowed.
apiRouter.use('/users/:username/ratings', userRatingsRouter);
apiRouter.use('/listings/:id/rating', listingRatingRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/friends', friendsRouter);
apiRouter.use('/blocks', blocksRouter);
apiRouter.use('/listings', listingsRouter);
apiRouter.use('/me', meListingsRouter);
apiRouter.use('/conversations', conversationsRouter);
apiRouter.use('/attachments', attachmentsRouter);
apiRouter.use('/api-keys', apiKeysRouter);
apiRouter.use('/notifications', notificationsRouter);
apiRouter.use('/two-factor', twoFactorRouter);
// Registered before the admin module's own router (F11), which must not shadow this path.
apiRouter.use('/admin/users/:id/two-factor', adminTwoFactorRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/account', accountRouter);
apiRouter.use('/reports', reportsRouter);
apiRouter.use('/mod', moderationRouter);
apiRouter.use('/status', statusRouter);
