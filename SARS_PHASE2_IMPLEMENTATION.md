# SARS Phase 2 implementation plan

Phase 2 should make dispatch records durable and shared across operators, then add live GPS, reliable notification status, and operational reporting. The current app supports a local demo.

## Current baseline

| Area | What the app supports today |
| --- | --- |
| Accounts | SQLite stores accounts, sessions, and driver-to-ambulance links. The backend checks roles and limits drivers to their assigned ambulance. |
| Emergency records | The frontend saves reports in browser storage. The backend emergency API uses memory and is separate from the frontend workflow. |
| Fleet and dispatch | The backend stores fleet and dispatch state in memory. Fleet views poll the backend every second. The five-second auto-dispatch starts after valid road routes are ready. |
| Tracking | TomTom supplies road geometry and travel estimates. The backend simulates motion along the route and supplies position and remaining ETA to the UI. |
| WhatsApp | Twilio receives dispatch notifications. The tracking page shows provider acceptance and the message reference. Final delivery can be checked in Twilio Console. |
| Analytics | Fleet status uses backend data. Historical reports still include demo data. |

## Required work in order

1. **Persist operational records.** Add versioned database migrations for ambulances, emergencies, dispatches, routes, dispatch events, and notification attempts. Move emergency creation and updates to the backend. Preserve existing browser reports through an explicit import if they need to be retained. Verify that dispatches survive restart and appear in a second operator's session.
2. **Make assignment atomic.** Reserve the ambulance and record the dispatch in one transaction. Enforce one active assignment per ambulance and emergency, and make retries return the original dispatch. Send WhatsApp after the transaction commits and record each notification attempt separately. Test two dispatchers competing for the same vehicle.
3. **Track notification delivery.** Store the Twilio message reference and final delivery status. Verify callback signatures and handle repeat or out-of-order callbacks. Provide a notification retry action that does not create another dispatch. Use approved WhatsApp templates where required. [Twilio message statuses](https://www.twilio.com/docs/messaging/api/message-resource)
4. **Add live GPS when a driver app or device feed is available.** Accept authenticated, timestamped position updates for the assigned ambulance. Keep the latest location separate from GPS history and show when a position is stale. Keep simulation available for demos. Continue polling until update volume or latency justifies WebSockets.
5. **Prepare a shared deployment.** Use HTTPS, secure session cookies, controlled staff onboarding, audit logs, and a documented backup and restore process. Add automated coverage for permissions, concurrent dispatch, and delivery updates. Replace demo analytics with reports calculated from stored dispatch events.

## Database recommendation

Keep **SQLite for local development and the single-instance demo**. It already stores accounts, sessions, and driver links. The first priority is durable server-side storage for fleet, incidents, and dispatches. [SQLite guidance](https://www.sqlite.org/whentouse.html)

Use **PostgreSQL with PostGIS for a shared deployment with concurrent dispatchers and live GPS**. Use PostgreSQL transactions and database constraints to prevent double-dispatch. Store each ambulance's latest location separately from its timestamped GPS history. Use PostGIS to shortlist nearby available ambulances, then rank them by road ETA from TomTom. [PostgreSQL locking](https://www.postgresql.org/docs/current/explicit-locking.html) · [PostGIS distance queries](https://postgis.net/docs/ST_DWithin.html)

## Optional follow-on work

Add Docker Compose if the team needs repeatable local setup. Consider offline PWA support, SMS fallback, and richer analytics once the core workflow is stable. Add Redis or a separate task queue when workload and retry requirements justify them.

See the [README](./README.md) for local setup and the [WhatsApp guide](./WHATSAPP_INTEGRATION_GUIDE.md) for Sandbox configuration.
