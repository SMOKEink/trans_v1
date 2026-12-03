import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { z } from '@jotia/shared';
import { api, app, ORIGIN } from './helpers/http';
import { validate } from '../src/lib/validate';
import { errorHandler } from '../src/middleware/error-handler';
import { loggedInUser } from './helpers/factories';

describe('T04 foundation: app basics', () => {
  it('GET /api/health → ok (database reachable)', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('unknown route → JSON 404 with our error format', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  });

  it('invalid JSON body → 400 INVALID_JSON (never 500)', async () => {
    const res = await api()
      .post('/api/anything')
      .set('Content-Type', 'application/json')
      .send('{"broken": ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('JSON body over 100 KB → 413', async () => {
    const res = await api()
      .post('/api/anything')
      .send({ text: 'x'.repeat(150_000) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('sends security headers, no HSTS on localhost, no X-Powered-By', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['strict-transport-security']).toBeUndefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('keeps the request ID given by nginx', async () => {
    const res = await request(app).get('/api/health').set('X-Request-Id', 'abc-123');
    expect(res.headers['x-request-id']).toBe('abc-123');
  });

  it('/metrics is not served by the main app', async () => {
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(404);
  });
});

describe('T04 foundation: validate() + error handler', () => {
  const schema = z.strictObject({ title: z.string().min(3), price: z.number().int().min(0) });
  const mini = express();
  mini.use(express.json());
  mini.post('/thing', (req, res) => {
    res.json(validate(schema, req.body));
  });
  mini.use(errorHandler);

  it('returns the clean value for a valid body', async () => {
    const res = await request(mini).post('/thing').send({ title: 'Bike', price: 10 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ title: 'Bike', price: 10 });
  });

  it('garbage → 400 VALIDATION_FAILED with one code per field', async () => {
    const res = await request(mini).post('/thing').send({ title: 'x', price: -1, role: 'ADMIN' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.fields).toEqual({
      title: 'TOO_SHORT:3',
      price: 'TOO_SMALL:0',
      role: 'UNKNOWN_FIELD',
    });
  });

  it('a body that is not an object → 400, never 500', async () => {
    for (const body of [[], 'text', 12]) {
      const res = await request(mini).post('/thing').send(JSON.stringify(body)).type('json');
      expect(res.status).toBe(400);
    }
  });
});

describe('T04 foundation: CSRF Origin check', () => {
  it('refuses a cookie-authenticated write from another website', async () => {
    const { cookie } = await loggedInUser();
    const res = await request(app)
      .post('/api/anything')
      .set('Cookie', cookie)
      .set('Origin', 'https://evil.example')
      .send({});
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
  });

  it('refuses a cookie-authenticated write without Origin', async () => {
    const { cookie } = await loggedInUser();
    const res = await request(app).post('/api/anything').set('Cookie', cookie).send({});
    expect(res.status).toBe(403);
  });

  it('lets our own site through (then the route decides: here 404)', async () => {
    const { cookie } = await loggedInUser();
    const res = await request(app)
      .post('/api/anything')
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send({});
    expect(res.status).toBe(404);
  });
});

describe('NUL characters (PostgreSQL cannot store them)', () => {
  it('are refused with 400 in any JSON body field and in query strings, never a 500', async () => {
    const { cookie } = await loggedInUser();
    const body = await api(cookie).patch('/api/users/me').send({ bio: 'a\u0000b' });
    expect(body.status).toBe(400);
    expect(body.body.error.fields).toEqual({ 'body.bio': 'INVALID_CHARACTER' });
    const nested = await api(cookie)
      .post('/api/listings')
      .send({ title: 'ok', extra: { deep: ['x\u0000'] } });
    expect(nested.status).toBe(400);
    const query = await api().get('/api/listings?q=a%00b');
    expect(query.status).toBe(400);
  });
});
