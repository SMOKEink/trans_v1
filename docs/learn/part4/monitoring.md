# Monitoring — explained (Part 4, hnemmass)

> Short template (Part 4). Rebuild order: `docs/BUILD_GUIDE.md` → "F07".

## 1. Why this feature exists
Without monitoring we find out the site is broken when a user tells us. The subject's module "Monitoring system with Prometheus and Grafana" asks for: metrics collection, exporters, custom dashboards, alert rules and a secured Grafana. We measure the backend itself, the machine, PostgreSQL and nginx, show it on dashboards and raise alerts when something is wrong.

## 2. The choices we made
- **Pull, not push** → options: the app pushes numbers to a server / Prometheus pulls from the app → chosen: pull → if the backend dies it stops answering, and Prometheus sees `up == 0` immediately. With push, silence is ambiguous (dead or just quiet?). The app also does not need to know where Prometheus is.
- **Grafana on top of Prometheus** → options: Prometheus' own web page only / Grafana → chosen: Grafana → Prometheus' page is for one-off queries; Grafana gives saved dashboards, a rules page and logins. Dashboards are JSON files provisioned at startup, so a fresh `make` gives the same result with no clicking.
- **Route patterns, not URLs, as labels** → options: `/api/listings/42` / `/api/listings/:id` → chosen: pattern → every different label value is a separate time series kept in memory (cardinality). Real URLs or user IDs would grow without limit and also leak private data into the metrics. Unknown URLs become `unmatched`.
- **Metrics on an internal port (9100)** → options: `/metrics` on the public app / separate port → chosen: separate port that nginx never forwards → metrics describe our internals. Prometheus reaches `backend:9100` on Docker's internal network; from outside, `/metrics` gives 404 (and a test checks it).
- **Exporters instead of our own code** → options: write collectors / use the official exporters → chosen: exporters (node, postgres, nginx) → maintained, standard metric names, nothing for us to maintain or defend. We only wrote the configuration and the dashboard queries.
- **Alertmanager left out** → options: add Alertmanager + Slack/email / rules only → chosen: rules only → the module needs alerting rules, which Prometheus evaluates and Grafana displays. Sending notifications needs an external service. In production we would add Alertmanager.
- **nginx starts without waiting for Grafana** → nginx resolves `grafana` when a request arrives (`resolver 127.0.0.11` and a variable in `proxy_pass`), so a slow Grafana never stops the website from starting.

## 3. How it works
1. A request arrives at the backend. `backend/src/middleware/metrics.ts` waits for the response to finish, then reads the route pattern (`req.baseUrl + req.route.path`) and increments `http_requests_total` and records the duration in `http_request_duration_seconds`. `/api/health` is skipped.
2. Business code calls tiny functions from `backend/src/lib/metrics.ts` (`countSignup()`, `countFailedLogin()`, later `countListingPublished()`, `countMessageSent()`, `setOnlineUsers()`). `lib/socket.ts` adjusts the `socketio_connections` gauge.
3. The metrics server of `lib/metrics.ts` (port 9100) prints the registry as text.
4. Prometheus (`infra/prometheus/prometheus.yml`) scrapes backend, node-exporter, postgres-exporter, nginx-exporter every 15 s and stores 7 days in the `prometheus-data` volume. nginx-exporter reads `http://nginx:8080/stub_status`, an internal server block in `infra/nginx/nginx.conf` (private IPs only, port not published).
5. `infra/prometheus/alerts.yml` holds the 7 alert rules; `alerts.test.yml` tests some with `promtool test rules`.
6. Grafana (`docker-compose.yml`) loads `infra/grafana/provisioning/` (data source `prometheus`, folder "jotia") and the 3 dashboards in `infra/grafana/dashboards/`. The browser reaches it at `https://localhost:8443/grafana/` through nginx; Grafana's own security headers apply, not our app's CSP.

## 4. The rules that keep it safe and correct
- Prometheus, the exporters and port 9100 have no published port: only nginx is reachable from outside.
- Grafana: login required (`GF_AUTH_ANONYMOUS_ENABLED=false`), no self-signup, admin password from `.env`, no telemetry / update check / news feed (no call to the outside).
- Metrics never use user IDs, e-mails or real URLs as labels.
- Dashboard files are mounted read-only and cannot be edited from the UI (`allowUiUpdates: false`): git stays the truth.

## 5. How to change it
- **Add a metric**: in `backend/src/lib/metrics.ts` create a `Counter`, export a small function, call it from the service after the transaction commits. Then query it in a panel. Add a test in `backend/test/metrics.test.ts`.
- **Add a panel**: edit the dashboard JSON (copy a panel, change `id`, `gridPos`, `expr`) and run `docker compose restart grafana`, or build it in the Grafana UI, "Export" → "JSON", and paste the file.
- **Add an alert**: append a rule in `infra/prometheus/alerts.yml` (`expr`, `for`, `labels`, `annotations`), add a case in `alerts.test.yml`, run `promtool check rules` and `promtool test rules`, then `docker compose restart prometheus`.

## 6. Words to know
- **Metric**: a number measured over time (counter: only goes up; gauge: goes up and down; histogram: counts values in buckets, used for response times).
- **Label**: a key/value tag on a metric (`method="GET"`). Each distinct combination is its own time series.
- **Cardinality**: the number of distinct label combinations. Too many exhaust memory.
- **Scrape**: Prometheus fetching `/metrics` from a target.
- **Exporter**: a small program that turns another system's statistics into Prometheus metrics.
- **p95**: the response time that 95% of requests are faster than.
- **Provisioning**: Grafana loading its data sources and dashboards from files at startup.
- **Alert rule / `for`**: a query that must stay true for a given time before the alert fires.
- **Alertmanager**: the Prometheus component that sends alert notifications (not used here).
