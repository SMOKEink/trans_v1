import request from 'supertest';
import { createApp } from '../../src/app';

// One Express app for the whole test file (no network port needed: supertest calls it directly).
export const app = createApp();
export const ORIGIN = 'https://localhost:8443';

// Requests as a browser on our site would send them (Origin header set).
// Pass a session cookie to act as a logged-in user: `api(cookie).post('/api/...')`.
export function api(cookie?: string) {
  const agent = request(app);
  const wrap = (method: 'get' | 'post' | 'put' | 'patch' | 'delete') => (url: string) => {
    const req = agent[method](url).set('Origin', ORIGIN);
    return cookie ? req.set('Cookie', cookie) : req;
  };
  return {
    get: wrap('get'),
    post: wrap('post'),
    put: wrap('put'),
    patch: wrap('patch'),
    delete: wrap('delete'),
  };
}
