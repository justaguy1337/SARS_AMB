# SARS · Smart Ambulance Routing System

SARS is a demo for reviewing emergency calls, assigning ambulances, and tracking dispatches. It uses React and Material UI, FastAPI, TomTom for road routing, Groq for call transcription, and Twilio for WhatsApp.

## Run with Docker

Use Docker Desktop in Linux container mode, or Docker Engine with Docker Compose v2.24 or later. Run the commands from the repository root.

1. Add `SARS_POSTGRES_PASSWORD` to the repository-root `.env`. Use a long, random password made of letters and numbers so it can be used directly in a PostgreSQL connection URL. Keep this password for the lifetime of the database volume. To use your own TomTom key, add `REACT_APP_TOMTOM_API_KEY` to the same file.
2. For Dispatcher or Admin signup, call transcription, or WhatsApp, follow [backend setup step 3](#first-time-backend-setup). Compose supplies `SARS_DATABASE_URL` for its PostgreSQL container. If reusing a local `backend/.env`, leave `SARS_SECURE_COOKIES` unset for local HTTP.
3. Build and start the stack.

   ```powershell
   docker compose up --build --wait
   ```

Open [the app](http://localhost:3000) or [the API docs](http://localhost:3000/docs). If port 3000 is busy, set `SARS_HTTP_PORT` in the repository-root `.env` and open that port instead. The backend applies migrations and adds the demo fleet and 20 completed demo emergencies automatically. Startup skips demo records that already exist. Set `SARS_SEED_DEMO=0` in the repository-root `.env` before starting if you want to skip seeding.

Use `docker compose down` to stop the stack. Named volumes keep PostgreSQL records and SQLite accounts across container restarts and rebuilds. Docker uses its own databases. Existing local logins and dispatch records stay in their original databases. Re-run `docker compose up --build --wait` after code changes or a TomTom key change. Run `docker compose logs backend` if the API fails to start.

## Run locally without Docker

Requires Node.js 24 with npm, Python 3.11 or later, and PostgreSQL.

### First-time backend setup

1. Create a PostgreSQL database named `sars` and note the username and password of its owner.
2. From the repository root, run these commands in PowerShell.

   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   ```

3. From `backend/`, create `.env` from the example if you haven't already.

   ```powershell
   if (!(Test-Path .env)) { Copy-Item .env.example .env }
   ```

   Edit `backend/.env` for the features you want to use.

   | Feature | Settings |
   | --- | --- |
   | **PostgreSQL (required)** | Set `SARS_DATABASE_URL` to `postgresql://YOUR_USER:YOUR_PASSWORD@localhost:5432/sars`. Use your PostgreSQL credentials and URL-encode special characters in them. |
   | **Dispatcher and Admin signup** | Choose different long, random values for `SARS_DISPATCHER_SETUP_CODE` and `SARS_ADMIN_SETUP_CODE`. Enter the matching code when creating an account for that role. |
   | **Call transcription (optional)** | Set `GROQ_API_KEY` to your Groq API key. |
   | **WhatsApp notifications (optional)** | Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_WHATSAPP_NUMBER` using your Twilio sender. For delivery callbacks or an approved assignment template, see `SARS_TWILIO_CALLBACK_BASE_URL` and `SARS_TWILIO_ASSIGNMENT_CONTENT_SID` in the [WhatsApp setup guide](./WHATSAPP_INTEGRATION_GUIDE.md). |
   | **Custom frontend origin or HTTPS deployment (optional)** | Set `SARS_FRONTEND_ORIGINS` to a comma-separated list of allowed frontend origins if they differ from the local defaults. On HTTPS deployments, use `SARS_SECURE_COOKIES=1` if the backend sits behind a proxy and sees incoming requests as HTTP. |

4. From `backend/`, apply the migrations to create the database tables.

   ```powershell
   python migrate.py
   ```

   To add the demo fleet and historical incidents during setup, use `python migrate.py --seed-demo` in this step.

### Start the app after setup

Run migrations when setting up a new database or after pulling changes that add migration files. Start the backend from the repository root in PowerShell.

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m uvicorn main:app --reload
```

In another terminal at the repository root, run `npm ci` once to install dependencies, then start the frontend with `npm run start`.

```powershell
npm run start
```

Open [the app](http://localhost:3000) and [interactive API docs](http://localhost:8000/docs). For frontend configuration, use a `.env` file at the repository root. Set `REACT_APP_TOMTOM_API_KEY` to use your TomTom key for maps and routing, and set `REACT_APP_API_URL` if you change the backend URL. Restart the corresponding service after changing its environment settings.

## Accounts and roles

Choose **Create an account**, enter your details, and select a role.

- **Driver** sees the assigned ambulance and dispatch route. A Dispatcher or Admin can link a registered account in **Ambulances → vehicle details → Link driver account**.
- **Dispatcher** can log emergencies, manage ambulance assignments, and dispatch vehicles.
- **Admin** also has access to Analytics.

Dispatcher and Admin signup require their respective setup codes. Set separate random values for `SARS_DISPATCHER_SETUP_CODE` and `SARS_ADMIN_SETUP_CODE` in `backend/.env`.

## Dispatch workflow

1. Open **Active Emergencies → New Emergency**. Enter the incident details, or upload a call recording and review the extracted information.
2. Choose **Review ambulance routes**. The five-second countdown starts once a valid road route is ready. You can cancel it, dispatch immediately, or select another ambulance to restart the active countdown.
3. To log the incident and assign a vehicle later, choose **Save for later**. It appears as **Awaiting dispatch**.
4. After dispatch, open **Dispatch Tracking** to see the simulated position, pickup ETA, and remaining route. The blue line shows the road ahead and clears when the ambulance arrives.

For notification configuration and delivery troubleshooting, see the [WhatsApp integration guide](./WHATSAPP_INTEGRATION_GUIDE.md).

If this browser contains reports from before shared storage, **Active Emergencies → Import local reports** copies them to PostgreSQL. The import skips existing report IDs. Browser copies stay available, and the import omits historical ambulance assignments.

## Data and project structure

- `src/pages/` contains the dashboard, emergency workflow, fleet management, and tracking.
- `src/services/` contains API, session, fleet, and routing integrations.
- `backend/routers/` contains the FastAPI endpoints. `backend/services/` handles journeys, accounts, transcription, and WhatsApp.
- Accounts, sessions, and driver links are stored in `backend/data/accounts.sqlite3`. PostgreSQL stores emergency reports, fleet records, dispatches, routes, dispatch events, and notification attempts. Tracked journeys resume from their stored start time after a backend restart.

## Database recommendation

**SQLite** fits the account store on a single backend host. Keep it on a durable local volume. Move authentication to shared storage before deploying across multiple hosts. [SQLite guidance](https://www.sqlite.org/whentouse.html)

**PostgreSQL** now stores operational records and uses transactions and uniqueness constraints to prevent double-dispatch. Add **PostGIS** when live GPS needs nearby-vehicle searches. Keep the latest position separate from timestamped GPS history, then use TomTom road ETAs to rank nearby vehicles. [PostgreSQL locking](https://www.postgresql.org/docs/current/explicit-locking.html) · [PostGIS distance queries](https://postgis.net/docs/ST_DWithin.html)

See the [Phase 2 implementation plan](./SARS_PHASE2_IMPLEMENTATION.md) for the remaining work and its order.

Keep `backend/.env` private. See the [MIT license](./LICENSE).
