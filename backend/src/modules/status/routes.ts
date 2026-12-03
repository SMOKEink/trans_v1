import { Router } from 'express';
import { tooManyRequests } from '../../lib/errors';
import { RateLimiter } from '../../lib/rate-limit';
import { getStatus } from './service';

// GET /api/status: public. Always answers 200 when the backend runs (so the page can show
// "database: error" instead of an error page). /api/health stays the one Docker uses.
export const statusRouter = Router();

const limiter = new RateLimiter(60); // 60 per minute per IP: the page asks every 30 s

statusRouter.get('/', async (req, res, next) => {
  try {
    const wait = limiter.hit(req.ip ?? 'unknown');
    if (wait > 0) throw tooManyRequests(wait);
    res.json(await getStatus());
  } catch (error) {
    next(error);
  }
});
