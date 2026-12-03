import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from './helpers/http';

describe('F06 OpenAPI document', () => {
  it('is public and describes every endpoint, the key scheme and the error format', async () => {
    const res = await request(app).get('/api/public/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = res.body;
    expect(doc.openapi).toMatch(/^3\./);
    expect(doc.components.securitySchemes.ApiKeyAuth).toMatchObject({
      type: 'apiKey',
      in: 'header',
      name: 'X-API-Key',
    });
    const operations = Object.entries(doc.paths).flatMap(([path, item]) =>
      Object.keys(item as object).map((method) => `${method.toUpperCase()} ${path}`),
    );
    expect(operations.sort()).toEqual(
      [
        'GET /listings',
        'POST /listings',
        'GET /listings/{id}',
        'PUT /listings/{id}',
        'DELETE /listings/{id}',
        'POST /listings/{id}/photos',
        'DELETE /listings/{id}/photos/{photoId}',
        'GET /categories',
        'GET /me/listings',
      ].sort(),
    );
    // Generated from the Zod schemas: the search query and the create body are really there.
    const search = doc.paths['/listings'].get.parameters.map((p: { name: string }) => p.name);
    expect(search).toEqual(
      expect.arrayContaining(['q', 'category', 'city', 'minPrice', 'sort', 'page']),
    );
    const body = doc.paths['/listings'].post.requestBody.content['application/json'].schema;
    expect(JSON.stringify(body)).toContain('categoryKey');
    // 401 / 429 documented, 429 with Retry-After.
    const responses = doc.paths['/listings'].get.responses;
    expect(responses['401']).toBeDefined();
    expect(responses['429'].headers['Retry-After']).toBeDefined();
    expect(doc.paths['/listings/{id}'].get.responses['404']).toBeDefined();
    expect(doc.paths['/listings/{id}'].put.responses['409']).toBeDefined();
    expect(doc.components.schemas.Error).toBeDefined();
  });
});

describe('F06 Swagger UI under our Content Security Policy', () => {
  it('serves the docs page and every asset it references, with the CSP header', async () => {
    const page = await request(app).get('/api/public/docs/');
    expect(page.status).toBe(200);
    expect(page.headers['content-type']).toMatch(/html/);
    const csp = page.headers['content-security-policy'];
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain('unsafe-eval');
    // No inline script: every <script> has a src (inline scripts would be blocked by the CSP).
    const scripts = [...page.text.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1] ?? '');
    expect(scripts.length).toBeGreaterThan(0);
    for (const attrs of scripts) expect(attrs).toMatch(/\bsrc=/);
    expect(page.text).not.toMatch(/\son[a-z]+=/i); // no inline event handlers

    const assets = [...page.text.matchAll(/(?:src|href)="([^"]+\.(?:js|css|png))"/g)].map(
      (m) => m[1] ?? '',
    );
    expect(assets.length).toBeGreaterThanOrEqual(3);
    for (const asset of assets) {
      const url = new URL(asset, 'https://localhost:8443/api/public/docs/').pathname;
      const res = await request(app).get(url);
      expect(res.status, url).toBe(200);
    }
  });

  it('needs no API key and sets no cookie; the page points at the generated JSON', async () => {
    const init = await request(app).get('/api/public/docs/swagger-ui-init.js');
    expect(init.status).toBe(200);
    expect(init.text).toContain('/api/public/v1/openapi.json');
    expect(init.headers['set-cookie']).toBeUndefined();
  });
});
