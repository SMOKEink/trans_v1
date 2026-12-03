import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { config } from '../../src/lib/config';

// A fake 42 server for the tests (we NEVER call the real 42). Each test sets what the two
// endpoints answer; the server records what it received so tests can check our requests.
export interface FakeReply {
  status?: number;
  body?: unknown; // objects are sent as JSON, strings as they are (to test broken JSON)
  delayMs?: number;
}

export interface Fake42 {
  url: string;
  tokenReply: FakeReply;
  meReply: FakeReply;
  tokenRequests: URLSearchParams[];
  meAuthorizations: (string | undefined)[];
  reset(): void;
  close(): Promise<void>;
}

export async function startFake42(): Promise<Fake42> {
  const fake = {
    tokenReply: {} as FakeReply,
    meReply: {} as FakeReply,
    tokenRequests: [] as URLSearchParams[],
    meAuthorizations: [] as (string | undefined)[],
  };
  const defaults = () => {
    fake.tokenReply = { body: { access_token: 'fake-access-token', token_type: 'bearer' } };
    fake.meReply = { body: { id: 1001, login: 'jdoe', email: 'ignored@student.42.fr' } };
    fake.tokenRequests = [];
    fake.meAuthorizations = [];
  };
  defaults();

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      let reply: FakeReply;
      if (req.method === 'POST' && req.url === '/oauth/token') {
        fake.tokenRequests.push(new URLSearchParams(Buffer.concat(chunks).toString('utf8')));
        reply = fake.tokenReply;
      } else if (req.method === 'GET' && req.url === '/v2/me') {
        fake.meAuthorizations.push(req.headers.authorization);
        reply = fake.meReply;
      } else {
        reply = { status: 404, body: {} };
      }
      setTimeout(() => {
        if (res.destroyed) return;
        res.statusCode = reply.status ?? 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? {}));
      }, reply.delayMs ?? 0);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // The backend reads config.FORTY_TWO_API_URL at each call, so we can point it to the fake.
  (config as { FORTY_TWO_API_URL: string }).FORTY_TWO_API_URL = url;

  return {
    url,
    get tokenReply() {
      return fake.tokenReply;
    },
    set tokenReply(value: FakeReply) {
      fake.tokenReply = value;
    },
    get meReply() {
      return fake.meReply;
    },
    set meReply(value: FakeReply) {
      fake.meReply = value;
    },
    get tokenRequests() {
      return fake.tokenRequests;
    },
    get meAuthorizations() {
      return fake.meAuthorizations;
    },
    reset: defaults,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
