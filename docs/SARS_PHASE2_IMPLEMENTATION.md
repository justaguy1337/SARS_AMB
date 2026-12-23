# SARS Phase 2 implementation plan

Phase 2 makes dispatch records durable and shared across operators. Live GPS and deployment readiness remain separate milestones.

## Current baseline

| Area | What the app supports today |
| --- | --- |
| Accounts | SQLite stores accounts, sessions, and driver-to-ambulance links. The backend checks roles and limits drivers to their assigned ambulance. |
| Emergency records | Operators share PostgreSQL records. They can explicitly import reports from browser storage. |
| Fleet and dispatch | PostgreSQL stores the fleet, dispatches, route geometry, and dispatch events. Fleet views poll the backend every second. Auto-dispatch starts after valid road routes are ready. |
| Tracking | TomTom supplies road geometry and travel estimates. The backend simulates motion along the route and supplies position and remaining ETA to the UI. |
| WhatsApp | The backend submits notifications after committing dispatch. Signed callbacks update each attempt, and operators can retry a confirmed failure from tracking. Public HTTPS is required for live callbacks. |
| Analytics | Fleet status uses backend data. Historical reports still include demo data. |
| Local deployment | Docker Compose starts the React frontend, FastAPI backend, and PostgreSQL. Nginx serves the frontend and proxies the API on the same origin. |

## Implemented scope

1. **Persist operational records.** Versioned migrations create the PostgreSQL schema. Emergency creation, edits, and archiving use the backend. The browser import copies reports and skips duplicate IDs.
2. **Make assignment atomic.** One transaction reserves the ambulance, records the dispatch, and queues its first WhatsApp attempt. Database constraints allow at most one active assignment per ambulance or emergency. A retry with the same request ID returns the original dispatch.
3. **Track notification delivery.** Verified callbacks update the matching attempt and ignore stale status changes. Operators can retry confirmed failures. Approved WhatsApp templates can be configured for out-of-window assignments. [Twilio message statuses](https://www.twilio.com/docs/messaging/api/message-resource)
4. **Package the local stack.** Compose waits for PostgreSQL, applies migrations, and seeds the demo fleet and 20 completed demo emergencies before starting FastAPI. Seeding skips existing records and can be disabled with `SARS_SEED_DEMO=0`. Named volumes persist PostgreSQL operations and SQLite accounts independently. See the [Docker setup](../README.md#run-with-docker).

Run the frontend suite with `npm test -- --watchAll=false`. For backend integration tests, set `SARS_TEST_DATABASE_URL` to a disposable PostgreSQL database and run `python -m unittest -v test_phase2_postgres` from `backend/`. The tests use a temporary schema and mock outbound WhatsApp.

## Remaining work

- **Live GPS.** Accept authenticated, timestamped position updates and indicate stale positions. Keep simulation available for demos. Continue polling until update volume or latency justifies WebSockets.
- **Shared deployment.** Configure a public HTTPS callback, secure cookies, controlled staff onboarding, and backup and restore. Move auth storage before multi-host deployment and replace demo analytics with reports from stored events.

## Database recommendation

Keep **SQLite for the local account store** on a single host. It stores accounts, sessions, and driver links. [SQLite guidance](https://www.sqlite.org/whentouse.html)

**PostgreSQL** now handles shared operational data and concurrent dispatch. Add **PostGIS** with live GPS. Store each ambulance's latest location separately from its timestamped GPS history. Use PostGIS to shortlist nearby available ambulances, then rank them by TomTom road ETA. [PostgreSQL locking](https://www.postgresql.org/docs/current/explicit-locking.html) · [PostGIS distance queries](https://postgis.net/docs/ST_DWithin.html)

## Optional follow-on work

Consider offline PWA support, SMS fallback, and richer analytics once the core workflow is stable. Add Redis or a separate task queue when workload and retry requirements justify them.

See the [README](../README.md) for local setup and the [WhatsApp guide](./WHATSAPP_INTEGRATION_GUIDE.md) for Sandbox configuration.
