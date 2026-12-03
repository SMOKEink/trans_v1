import { fortyTwoMeSchema, fortyTwoTokenSchema } from '@jotia/shared';
import { config } from '../../lib/config';

// The ONLY two HTTP calls we make to 42 (design A3 → "42 accounts"). Written by hand with fetch:
// no OAuth library. Every call has a 5 second timeout; any problem on 42's side (timeout, network
// error, 5xx, answer that is not what we expect) becomes FortyTwoUnavailable → page with status 503.

export const fortyTwoSettings = { timeoutMs: 5000 }; // a variable (not a constant) only so tests can shorten it

export class FortyTwoUnavailable extends Error {}
// 42 answered 4xx: the authorization code was refused (expired, already used, wrong secret…).
export class FortyTwoRefused extends Error {}

export interface FortyTwoIdentity {
  id: number;
  login: string;
}

export const callbackUrl = () => new URL('/api/auth/42/callback', config.PUBLIC_URL).toString();

async function call(url: string, init: RequestInit): Promise<unknown> {
  try {
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(fortyTwoSettings.timeoutMs),
    });
    if (response.status >= 500) throw new FortyTwoUnavailable();
    if (response.status >= 400) throw new FortyTwoRefused();
    return await response.json(); // also covered by the timeout; broken JSON throws → unavailable
  } catch (error) {
    if (error instanceof FortyTwoRefused) throw error;
    throw new FortyTwoUnavailable(); // timeout, connection refused, DNS, bad JSON…
  }
}

// Step 1: trade the one-time `code` for an access token.
async function exchangeCode(code: string): Promise<string> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: config.FORTY_TWO_CLIENT_ID,
    client_secret: config.FORTY_TWO_CLIENT_SECRET,
    code,
    redirect_uri: callbackUrl(),
  });
  const json = await call(`${config.FORTY_TWO_API_URL}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  });
  const parsed = fortyTwoTokenSchema.safeParse(json);
  if (!parsed.success) throw new FortyTwoUnavailable();
  return parsed.data.access_token;
}

// Step 2: ask 42 who this is. We keep ONLY the id and the login; the token is then forgotten.
async function fetchIdentity(accessToken: string): Promise<FortyTwoIdentity> {
  const json = await call(`${config.FORTY_TWO_API_URL}/v2/me`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });
  const parsed = fortyTwoMeSchema.safeParse(json);
  if (!parsed.success) throw new FortyTwoUnavailable();
  return { id: parsed.data.id, login: parsed.data.login };
}

export async function fetchFortyTwoIdentity(code: string): Promise<FortyTwoIdentity> {
  return fetchIdentity(await exchangeCode(code));
}
