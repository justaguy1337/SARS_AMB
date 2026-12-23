# SARS — Smart Ambulance Routing System

SARS is a dispatch and fleet-tracking demo for emergency response teams. Dispatchers can log incidents, compare road routes, assign an ambulance, and monitor its progress to the pickup. Drivers see their assigned ambulance and route.

[Docker quick start](#run-with-docker) · [Configuration](#configuration) · [Dispatch workflow](#dispatch-workflow) · [Phase 2 roadmap](./docs/SARS_PHASE2_IMPLEMENTATION.md)

## Features

- **Emergency intake** with manual reports and optional Groq call transcription.
- **Route-based dispatch** using TomTom road routes and pickup ETAs. PostgreSQL constraints prevent multiple active assignments for the same ambulance or emergency.
- **Dispatch tracking** with a simulated ambulance position, a pickup countdown, and a route line that shrinks as the ambulance moves.
- **WhatsApp notifications** through Twilio, with delivery status and retry for confirmed failures. [WhatsApp integration guide](./docs/WHATSAPP_INTEGRATION_GUIDE.md)
- **Role-based access** for drivers, dispatchers, and admins.

Tracking uses simulated vehicle movement, and historical analytics include demo data. Live GPS and shared deployment are tracked in the [Phase 2 roadmap](./docs/SARS_PHASE2_IMPLEMENTATION.md).

## Run with Docker

Use Docker Desktop in Linux container mode, or Docker Engine with Docker Compose v2.24 or later. Run these steps from the repository root.

1. Create a root `.env` and set `SARS_POSTGRES_PASSWORD` to a long, random password made of letters and numbers. This password belongs to the Compose database. Keep it for the lifetime of its PostgreSQL volume.
2. To create a Dispatcher or Admin account, copy [backend/.env.example](./backend/.env.example) to `backend/.env` if needed and set the matching signup code. The [configuration tables](#configuration) also cover TomTom, Groq, and Twilio.
3. Build and start the stack.

   ```powershell
   docker compose up --build --wait
   ```

Open the [app](http://localhost:3000) or [API docs](http://localhost:3000/docs). Compose applies migrations and adds five demo ambulances and 20 completed demo emergencies on startup. Seeding skips existing records.

| Task | Command or setting |
| --- | --- |
| View backend logs | `docker compose logs backend` |
| Stop the stack and keep its data | `docker compose down` |
| Rebuild after code or TomTom key changes | `docker compose up --build --wait` |
| Skip demo seeding | Set `SARS_SEED_DEMO=0` in the root `.env` before startup |
| Use another local port | Set `SARS_HTTP_PORT` in the root `.env` and open that port |

Docker stores PostgreSQL records and SQLite accounts in separate named volumes. Existing records in a non-Docker installation remain in their original databases.

## Run locally without Docker

Use Node.js 24 with npm, Python 3.11 or later, and PostgreSQL. The commands below are for PowerShell.

### First-time backend setup

1. Create a PostgreSQL database named `sars` and note your database username and password.
2. From the repository root, create and activate the virtual environment, install dependencies, and create the backend environment file if needed.

   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   if (!(Test-Path .env)) { Copy-Item .env.example .env }
   ```

3. Set `SARS_DATABASE_URL` and any feature settings you need in `backend/.env`. [Backend configuration](#backend-configuration)
4. Apply the migrations from `backend/`.

   ```powershell
   python migrate.py
   ```

   Use `python migrate.py --seed-demo` to add the demo fleet and historical emergencies. Run migrations again when you pull new migration files.

### Start the app

In a PowerShell terminal at the repository root, start the backend.

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m uvicorn main:app --reload
```

In another terminal at the repository root, run `npm ci` once to install frontend dependencies. Start the frontend with `npm run start`.

Open the [app](http://localhost:3000) or [API docs](http://localhost:8000/docs).

## Configuration

### Repository-root configuration

| Variable | Used for |
| --- | --- |
| `SARS_POSTGRES_PASSWORD` | Required for Docker. Initializes the Compose PostgreSQL database. |
| `SARS_HTTP_PORT` | Optional Docker frontend port. Defaults to `3000`. |
| `SARS_SEED_DEMO` | Docker demo seeding. Defaults to `1`. Use `0` to skip it. |
| `REACT_APP_TOMTOM_API_KEY` | Your TomTom key for maps and routing. Rebuild the Docker image or restart the local frontend after changing it. |
| `REACT_APP_API_URL` | Optional API URL for a frontend run without Docker. Include the `/api` path, for example `http://localhost:8000/api`. In Docker, Nginx proxies requests from the frontend's own origin. |

### Backend configuration

Edit `backend/.env` using [backend/.env.example](./backend/.env.example) as a reference. Restart the local backend after changes. With Docker, run `docker compose up --wait` to apply changes to the backend environment.

| Feature | Variables |
| --- | --- |
| PostgreSQL | `SARS_DATABASE_URL` is required without Docker. Use `postgresql://YOUR_USER:YOUR_PASSWORD@localhost:5432/sars` and URL-encode special characters in the credentials. Compose supplies its own connection URL. |
| Staff signup | Set separate long, random values for `SARS_DISPATCHER_SETUP_CODE` and `SARS_ADMIN_SETUP_CODE`. Enter the matching code when creating an account. |
| Call transcription | Set `GROQ_API_KEY`. |
| WhatsApp | Set `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` for your Twilio account. Set `TWILIO_WHATSAPP_NUMBER` to your Twilio sender. The [WhatsApp guide](./docs/WHATSAPP_INTEGRATION_GUIDE.md) covers public HTTPS callbacks, templates, and delivery troubleshooting. |
| Custom frontend origins | Set `SARS_FRONTEND_ORIGINS` to a comma-separated list of allowed origins if they differ from the local defaults. |
| Secure session cookies | Use `SARS_SECURE_COOKIES=1` for an HTTPS deployment when the backend receives HTTP from a proxy. Leave it unset for local HTTP. |

Keep both `.env` files out of version control.

## Dispatch workflow

1. Sign in as a **Dispatcher** or **Admin** and open **Active Emergencies → New Emergency**. Enter the incident details or upload a call recording and review the extracted information.
2. Choose **Review ambulance routes** to compare routes. The five-second countdown starts once routes are ready, and you can cancel it before dispatch. Choose **Save for later** to keep the report under **Awaiting Dispatch**.
3. Follow the pickup ETA and remaining route in **Dispatch Tracking**. The ambulance becomes **At Scene** when it reaches the pickup.
4. Open the assigned unit's details under **Ambulances** and select **Return to service**. The emergency becomes **Completed** and the ambulance becomes **Available**.

Drivers see their assigned unit and dispatch route. Dispatchers and admins can link a registered driver under **Ambulances → View Details → Link driver account**. Admins also have access to **Analytics**.

For records created before shared storage, **Active Emergencies → Import local reports** copies legacy browser reports to PostgreSQL and skips existing IDs. Historical ambulance assignments are excluded from this import.

## Architecture and data

```mermaid
flowchart LR
    U["Dispatcher / Driver"] --> UI["React app<br/>dashboard, dispatch,<br/>tracking"]
    UI -->|"geocode, routes, traffic"| TT["TomTom APIs"]
    UI -->|"/api, 1 s fleet poll"| NG["Nginx<br/>static files + proxy"]
    NG --> API["FastAPI<br/>auth, validation,<br/>role checks"]

    API -->|"sign in"| AC[("SQLite<br/>accounts / sessions")]
    API -->|"call audio"| AI["Groq<br/>Whisper -> gpt-oss-120b<br/>field extraction"]
    API -->|"dispatch"| TX["Dispatch transaction<br/>lock -> validate -><br/>save + queue message"]
    API -->|"track"| JR["Journey snapshot<br/>simulated position + ETA"]

    TX --> PG[("PostgreSQL<br/>emergencies / units<br/>dispatches / events<br/>message queue")]
    JR --> PG
    PG -->|"pending message"| WK["Outbox worker<br/>claim -> send -> record"]
    WK --> TW["Twilio WhatsApp"]
    TW -.->|"signed status callback"| API
```

Tracking is simulated from the saved route and elapsed time. WhatsApp messages are sent after the dispatch is saved, so a slow Twilio response does not delay it.

| Component | Path and responsibility |
| --- | --- |
| React and Material UI | [`src/`](./src) contains the dashboard, operator workflows, tracking views, and integration clients. |
| FastAPI | [`backend/`](./backend) handles accounts, emergency reports, fleet operations, dispatch, and integrations. |
| PostgreSQL | Stores emergency reports, ambulances, dispatches, routes, events, and notification attempts. Schema changes live in [`backend/migrations/`](./backend/migrations). |
| SQLite | Stores accounts, sessions, and driver links in `backend/data/accounts.sqlite3` or the Docker accounts volume. |
| Docker Compose and Nginx | [`compose.yaml`](./compose.yaml) runs the local stack. [`docker/nginx.conf`](./docker/nginx.conf) serves the frontend and routes API requests to FastAPI. |

### Database recommendation

Use SQLite for accounts on a single backend host with persistent storage. Move the account store to shared storage before running multiple backend hosts. Keep PostgreSQL for operational data and consider PostGIS when live GPS needs nearby-vehicle searches. Store the latest vehicle position separately from GPS history, then rank nearby vehicles by road ETA. [Phase 2 roadmap](./docs/SARS_PHASE2_IMPLEMENTATION.md#database-recommendation)

## Tests

Run the frontend tests from the repository root.

```powershell
npm test -- --watchAll=false
```

For backend integration tests, activate the backend virtual environment and run these commands from `backend/` with a disposable PostgreSQL database. The suite creates a temporary schema and mocks outbound WhatsApp delivery.

```powershell
$env:SARS_TEST_DATABASE_URL = 'postgresql://YOUR_USER:YOUR_PASSWORD@localhost:5432/sars_test'
python -m unittest -v test_phase2_postgres
```

## License

Released under the [MIT License](./LICENSE).
