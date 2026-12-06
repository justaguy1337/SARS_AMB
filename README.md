# SARS · Smart Ambulance Routing System

SARS is a demo for reviewing emergency calls, assigning ambulances, and tracking dispatches. It uses React and Material UI, FastAPI, TomTom for road routing, Groq for call transcription, and Twilio for WhatsApp.

## Run locally

Requires Node.js with npm and Python 3.11 or later. From the repository root, start the backend in PowerShell:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
.\.venv\Scripts\python.exe -m uvicorn main:app --reload
```

In another terminal at the repository root:

```powershell
npm ci
npm start
```

Open [the app](http://localhost:3000). The backend serves [interactive API docs](http://localhost:8000/docs). If you change the backend URL, set `REACT_APP_API_URL` in a repository-root `.env` file. Set `REACT_APP_TOMTOM_API_KEY` there for TomTom and `GROQ_API_KEY` in `backend/.env` for transcription. Restart the corresponding service after changing its configuration.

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

## Data and project structure

- `src/pages/` contains the dashboard, emergency workflow, fleet management, and tracking.
- `src/services/` contains API, session, fleet, and routing integrations.
- `backend/routers/` contains the FastAPI endpoints. `backend/services/` handles journeys, accounts, transcription, and WhatsApp.
- Accounts, sessions, and driver links are stored in `backend/data/accounts.sqlite3`. Browser-created emergency reports are stored locally in the browser. Fleet and dispatch simulation data reset when the backend restarts.

## Database recommendation

Keep **SQLite for the local demo**. It already stores accounts, sessions, and driver links. Persist ambulances, emergencies, and dispatches next so operational records survive a restart and are shared across operators. [SQLite guidance](https://www.sqlite.org/whentouse.html)

Use **PostgreSQL with PostGIS** for a shared deployment with concurrent dispatchers and live GPS. Use transactions to prevent double-dispatch, store the latest ambulance position separately from GPS history, and use PostGIS to shortlist nearby vehicles before calculating road ETAs. [PostgreSQL locking](https://www.postgresql.org/docs/current/explicit-locking.html) · [PostGIS distance queries](https://postgis.net/docs/ST_DWithin.html)

See the [Phase 2 implementation plan](./SARS_PHASE2_IMPLEMENTATION.md) for the remaining work and its order.

Keep `backend/.env` private. See the [MIT license](./LICENSE).
