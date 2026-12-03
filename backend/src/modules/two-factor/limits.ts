import { RateLimiter } from '../../lib/rate-limit';
import { config } from '../../lib/config';

// Wrong 2FA codes per USER (login step, disable, new backup codes): 5 per minute, then 429.
// Why per user and not only per pending session: someone who knows the password could open many
// pending sessions (5 guesses each); this counter caps all of them together.
export const twoFactorFailures = new RateLimiter(config.RATE_LOGIN_PAIR_PER_MIN);

// For tests: forget all counters.
export function resetTwoFactorRateLimits() {
  twoFactorFailures.clear();
}
