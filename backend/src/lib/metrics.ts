import express from 'express';
import type { Server } from 'node:http';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

// Prometheus metrics. Served on a SEPARATE internal port that nginx never forwards:
// https://localhost:8443/metrics → 404. Prometheus scrapes backend:9100 directly.
//
// Rules: labels are NEVER a user ID or a real URL (privacy + cardinality: every distinct label value
// makes a new time series in memory). HTTP routes are labelled by their PATTERN (/api/listings/:id).
export const registry = new Registry();
collectDefaultMetrics({ register: registry }); // memory, CPU, event-loop lag, GC…

// ---------- HTTP (filled by middleware/metrics.ts) ----------
export const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'HTTP requests by method, route pattern and status',
  labelNames: ['method', 'route', 'status'],
  registers: [registry],
});

export const httpRequestDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP response time in seconds, by method, route pattern and status',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

// ---------- live ----------
export const socketConnections = new Gauge({
  name: 'socketio_connections',
  help: 'Open Socket.IO connections',
  registers: [registry],
});

const onlineUsers = new Gauge({
  name: 'online_users',
  help: 'Users with at least one open live connection',
  registers: [registry],
});

// F04 (presence) calls this whenever its count of online users changes.
export function setOnlineUsers(count: number) {
  onlineUsers.set(count);
}

// ---------- business ----------
const signupsTotal = new Counter({
  name: 'jotia_signups_total',
  help: 'Accounts created',
  registers: [registry],
});
const listingsPublishedTotal = new Counter({
  name: 'jotia_listings_published_total',
  help: 'Listings published',
  registers: [registry],
});
const messagesSentTotal = new Counter({
  name: 'jotia_messages_sent_total',
  help: 'Chat messages sent',
  registers: [registry],
});
const failedLoginsTotal = new Counter({
  name: 'jotia_failed_logins_total',
  help: 'Failed login attempts (wrong email or password)',
  registers: [registry],
});

export const countSignup = () => signupsTotal.inc();
export const countListingPublished = () => listingsPublishedTotal.inc(); // F05 calls it after commit
export const countMessageSent = () => messagesSentTotal.inc(); // F09 calls it after commit
export const countFailedLogin = () => failedLoginsTotal.inc();

export function startMetricsServer(port: number): Server {
  const app = express();
  app.disable('x-powered-by');
  app.get('/metrics', async (_req, res) => {
    res.set('Content-Type', registry.contentType);
    res.send(await registry.metrics());
  });
  return app.listen(port);
}
