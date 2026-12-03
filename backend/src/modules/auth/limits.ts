import { RateLimiter } from '../../lib/rate-limit';
import { config } from '../../lib/config';

// Rate limiters of the auth module (in memory, design A3). Values come from .env.
// - loginPairFailures: FAILED logins per (email + IP): the attacker is blocked, the real owner
//   (another IP) is not.
// - loginAccount: all login attempts on one email. loginIp: loose, all attempts from one IP.
export const loginPairFailures = new RateLimiter(config.RATE_LOGIN_PAIR_PER_MIN);
export const loginAccount = new RateLimiter(config.RATE_LOGIN_ACCOUNT_PER_MIN);
export const loginIp = new RateLimiter(config.RATE_LOGIN_IP_PER_MIN);
export const signupIp = new RateLimiter(config.RATE_SIGNUP_IP_PER_MIN);
// Wrong "current password" in settings (someone using a stolen session): per user.
export const reauthFailures = new RateLimiter(config.RATE_LOGIN_PAIR_PER_MIN);

// For tests: the limiters are module-level singletons, forget all counters.
export function resetAuthRateLimits() {
  for (const limiter of [loginPairFailures, loginAccount, loginIp, signupIp, reauthFailures]) {
    limiter.clear();
  }
}
