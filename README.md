# SmartMaintain

SmartMaintain is a maintenance application for monitored equipment. It connects sensor readings, alerts, and work orders so a technician can investigate a problem, record the work performed, and review the machine's maintenance history.

## Dashboard

| Page | What you can do |
| --- | --- |
| Overview | Review equipment, active alerts, and open work orders at a glance. |
| Assets | Search by name or location. Open a machine to inspect recent readings, related alerts, and completed maintenance. |
| Alerts | Browse and filter alerts by status. Inspect the triggering reading and threshold, mark an alert open, in progress, or resolved, and create or edit its linked work order. |
| Work Orders | Browse and open maintenance tasks. Update status, record the technician's diagnosis and work performed, and complete the order. |
| Analytics | Select a machine to plot up to 30 stored temperature readings and view the most recent temperature, vibration, and power values. Refresh to fetch new readings. |

## Maintenance workflow

The MQTT subscriber stores timestamped readings, groups repeated threshold violations into active alerts, and creates work orders for high or critical alerts. A technician can review an alert, update its status, and complete the associated work order. Each record has its own status.

The asset history lists completed work orders by completion time and shows the technician's notes alongside the nearest reading at or before completion and the first one after it, within 24 hours on each side.

Equipment can be registered through the REST API. Anomaly detection uses fixed thresholds. Machine-learning predictions are planned for a later stage.

## Architecture

| Directory | Role |
| --- | --- |
| [frontend/](frontend/) | React and TypeScript dashboard served by Vite |
| [backend/](backend/) | FastAPI, SQLAlchemy, and Alembic migrations for PostgreSQL |
| [mosquitto/](mosquitto/) | MQTT broker configuration |
| [simulator/](simulator/) | Python scripts that publish sample equipment telemetry |

## Run locally

Install Docker with Compose, Python 3.10 or later, and Node.js 22.12 or later. Run the following in PowerShell from the project root.

Create a root `.env` from [`.env.example`](.env.example). Set `DATABASE_URL` to match the PostgreSQL credentials in [`docker-compose.yml`](docker-compose.yml). For the bundled local database, use `postgresql+psycopg://smartmaintain:smartmaintain_dev@localhost:5432/smartmaintain`.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
docker compose up -d --wait db
cd backend
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

Open a second terminal at the project root.

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev -- --port 5173 --strictPort
```

Open the [dashboard](http://localhost:5173) or [interactive API documentation](http://127.0.0.1:8000/docs). On a fresh database, register equipment with `POST /api/v1/assets/`. The frontend defaults to the local API at `http://127.0.0.1:8000`. Set `VITE_API_URL` in a local `frontend/.env` if you need a different API address.

### Optional telemetry simulator

From the project root, start the broker and install the MQTT client.

```powershell
docker compose up -d mosquitto
.\.venv\Scripts\python.exe -m pip install "paho-mqtt>=2,<3"
```

Run the following commands in separate terminals. Set `ASSET_IDS` in [the simulator](simulator/multi_asset_simulator.py) to match the assets registered in your database.

```powershell
cd backend
..\.venv\Scripts\python.exe -m app.services.mqtt_subscriber
```

```powershell
.\.venv\Scripts\python.exe simulator/multi_asset_simulator.py
```
