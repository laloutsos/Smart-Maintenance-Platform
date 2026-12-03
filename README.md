# SmartMaintain

SmartMaintain is a maintenance application for monitored equipment. It connects sensor readings, alerts, and work orders so a technician can investigate a problem, record the work performed, and review the machine's maintenance history.

## Dashboard

| Page | What you can do |
| --- | --- |
| Overview | Review equipment, active alerts, and open work orders. Open a card to go directly to the matching list. |
| Assets | Register equipment, search by name or location, and check telemetry status. Open a machine to review its readings, alerts, and maintenance history. |
| Alerts | Browse and filter alerts by status. Inspect the triggering reading and threshold, mark an alert open, in progress, or resolved, and create or edit its linked work order. |
| Work Orders | Browse and open maintenance tasks. Update status, record the technician's diagnosis and work performed, and complete the order with an optional outcome. |
| Analytics | Select a machine to see its telemetry status, live temperature readings, latest sensor values, and ML failure forecast. Select an event to inspect readings around the time it occurred. |
| ML Report | Review recorded model warnings, work order outcomes, and warning time for confirmed failures within the forecast. |

The Overview cards link to all assets, operational assets, active alerts, and open or in-progress work orders. Status filters remain in the page URL and are restored on reload and browser Back. Asset lists are paginated.

## Maintenance workflow

Use **Add asset** to register a machine with a name, equipment type, and location. Open the machine and select **Edit asset** to update its details. **Delete asset** requires confirmation and is available for machines without linked measurements, alerts, or work orders.

The MQTT subscriber stores timestamped readings, groups repeated threshold violations into active alerts, and creates work orders for high or critical alerts. A technician can review an alert, update its status, and complete the associated work order. Each record has its own status.

When recording an intervention, choose **Confirmed failure**, **Preventive maintenance**, or **No fault found**. A confirmed failure can include its date and time, if known. The asset history lists completed work orders by completion time and shows the outcome and technician's notes alongside the nearest reading at or before completion and the first one after it, within 24 hours on each side.

In **Analytics**, the **Event Timeline** lists events for the selected machine. Select an event to mark its time on the temperature chart and load readings from one hour before to one hour after. The chart loads up to 100 of the closest readings on each side, and the sensor panel shows the last reading in that window. Select **Latest readings** to return to the recent view. **Refresh** reloads readings for the current view.

The asset timeline API lists alert detections, ML warning episodes, timestamped confirmed failures, and completed maintenance. Use `GET /api/v1/assets/{asset_id}/timeline/` to list events and `GET /api/v1/assets/{asset_id}/measurements/` to retrieve readings around an event. Both accept inclusive `start_at` and `end_at` timestamps with a timezone. The timeline also accepts an `event_type` filter. Measurements support `order=asc` for the earliest readings in a window.

Live anomaly detection uses fixed thresholds. An offline experiment compares those rules with a failure predictor on simulated telemetry. Analytics can score live pump readings with the exported model.

### Telemetry status

**Assets** and **Analytics** show when each machine's latest measurement was taken. The indicator refreshes every 30 seconds while either view is open.

- **Recent** means the latest reading is less than five minutes old.
- **Stale** means the latest reading is five minutes old or older.
- **No readings** means the machine has no stored measurement at or before the current time.

The asset list and detail GET routes return a `telemetry` object with `status` and `last_measured_at`. The timestamp is in UTC, and the dashboard displays it in the browser's local time. Telemetry status tracks measurement freshness independently of equipment status and the historical chart window.

## Architecture

| Directory | Role |
| --- | --- |
| [frontend/](frontend/) | React and TypeScript dashboard served by Vite |
| [backend/](backend/) | FastAPI, SQLAlchemy, and Alembic migrations for PostgreSQL |
| [mosquitto/](mosquitto/) | MQTT broker configuration |
| [simulator/](simulator/) | Python scripts for live demo telemetry and synthetic training data |
| [ml/](ml/) | Offline failure prediction experiments |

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

For an existing installation, run the Alembic upgrade before starting the updated backend. Open a second terminal at the project root for the frontend.

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev -- --port 5173 --strictPort
```

Open the [dashboard](http://localhost:5173) or [interactive API documentation](http://127.0.0.1:8000/docs). On a fresh database, open Assets and select **Add asset** to register your first machine. The frontend defaults to the local API at `http://127.0.0.1:8000`. Set `VITE_API_URL` in a local `frontend/.env` if you need a different API address.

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


### Synthetic training data

Generate a repeatable dataset for a first failure prediction experiment. Run this from the project root using Python 3.10 or later.

```powershell
python simulator/generate_training_data.py --output-dir simulator/generated/pump-demo
```

The generator uses the Python standard library and runs independently of the app. It simulates 30 pumps by default, sampled every five minutes. Some pumps develop gradual bearing wear and fail. Others operate for three days with changing loads and sensor noise. Use `--seed` and `--assets` to vary the dataset and select a fresh output directory for each run. The prediction horizon defaults to 60 minutes and can be set to 120 with `--horizon-minutes 120`.

| File | Contents |
| --- | --- |
| `measurements.csv` | Timestamped temperature, vibration, and power readings for each synthetic pump. |
| `failures.csv` | The failure time and cause assigned by the simulation. |
| `training.csv` | The current value, one-hour mean, and one-hour change for each sensor. The target column, `failure_within_60m` or `failure_within_120m`, is 1 if a failure occurs within that horizon and 0 if the pump remains operational during that period. |

The training features use readings through `window_end_at`. Each pump belongs to one of `train`, `validation`, or `test`, so evaluation can use pumps held out from training. Use the nine sensor feature columns as inputs. Keep the asset ID, timestamp, and split for grouping and inspection. The dataset is suitable for exercising the training and evaluation workflow. Estimating performance on physical equipment requires real measurements and verified failure records.


### Offline failure prediction experiment

The [model performance guide](instructions/ml_performance.md) explains the training setup, test results, and what the live score represents.

Run the experiment from the project root after creating `simulator/generated/pump-demo` as shown above. The experiment uses Python 3.11 or later and its own requirements file.

```powershell
.\.venv\Scripts\python.exe -m pip install -r ml/requirements.txt
.\.venv\Scripts\python.exe -m ml.run_experiment --data-dir simulator/generated/pump-demo
```

The [experiment](ml/run_experiment.py) fits `StandardScaler` and class-weighted L2 logistic regression on the training pumps. It uses the validation pumps to select the alert threshold that detects the most failures within a budget of one false alarm per 24 monitored pump-hours. It then scores the held-out pumps and compares the results with the app's temperature, vibration, and power thresholds.

An alarm starts at the first positive prediction in a consecutive run for the same pump. An alarm detects a failure if it starts within the prediction horizon before the failure. The runner reads the horizon from the target column in `training.csv`. The report includes the number of failures detected, the median warning time, and the number of false alarm episodes. Add `--report simulator/generated/pump-demo/experiment.json` to save a new JSON report with the scores and fitted coefficients.

To run the two-hour experiment on a fresh set of 100 pumps, generate a new dataset with a different seed.

```powershell
.\.venv\Scripts\python.exe simulator/generate_training_data.py --output-dir simulator/generated/pump-2h --horizon-minutes 120 --assets 100 --seed 43
.\.venv\Scripts\python.exe -m ml.run_experiment --data-dir simulator/generated/pump-2h --report simulator/generated/pump-2h/experiment.json
```

Run the alarm evaluation and dataset horizon tests with `python -m unittest ml.test_experiment` from the project root with the experiment dependencies installed.

### Helios Dairy live demo

Generate the two-hour dataset above and export the fitted model from the project root.

```powershell
.\.venv\Scripts\python.exe -m ml.run_experiment --data-dir simulator/generated/pump-2h --model-output simulator/generated/live-model.json
```

With the app, Mosquitto and the MQTT subscriber running, start the demo in a separate terminal at the project root. Install `paho-mqtt` as shown in the telemetry simulator instructions.

```powershell
.\.venv\Scripts\python.exe -X utf8 -m simulator.live_factory
```

The simulator registers five centrifugal pumps for a dairy plant and publishes temperature, vibration and power every five seconds. It fills any gaps in the initial hour of five-minute history, and reuses matching assets on restart. Press `Ctrl+C` in the simulator terminal to stop publishing.

Open **Analytics** and select **HD-102 Pasteurizer Circulation Pump** to see a simulated wear scenario. **ML Failure Prediction** shows the score, latest input timestamp, and forecast horizon and refreshes about every five seconds. The API scores one reading per five-minute bucket from the past hour plus the latest reading. It reports when the history is incomplete or stale. The model score comes from training on synthetic pump data. The MQTT subscriber stores each elevated episode with its issue time, score, threshold, model version, and forecast deadline. Sensor rules still generate their own alerts and work orders.

**Readings** and **Events** jump to the temperature chart and event history for the selected equipment. Use the event type filter to focus on ML warnings, sensor alerts, confirmed failures, or completed work. Selecting an event shows its surrounding readings.

#### Select a live scenario

Run one command from the project root.

```powershell
.\.venv\Scripts\python.exe -X utf8 -m simulator.live_factory --scenario normal
.\.venv\Scripts\python.exe -X utf8 -m simulator.live_factory --scenario bearing-wear
.\.venv\Scripts\python.exe -X utf8 -m simulator.live_factory --scenario load-spike
```

| Scenario | Asset to select in Analytics | What to watch |
| --- | --- | --- |
| `normal` | HD-101 Raw Milk Transfer Pump (Normal demo) | Stable sensor readings with small operating variations. |
| `bearing-wear` | HD-102 Pasteurizer Circulation Pump (Bearing wear demo) | Temperature and vibration rise over two minutes after a 20-second baseline. The pump continues in the worn state for inspection. |
| `load-spike` | HD-104 Chilled Water Pump (Load spike demo) | A brief increase in power reaches the sensor warning range and returns to baseline after about 100 seconds. |

Each scenario uses a dedicated asset so its history stays separate from the other modes. The terminal prints the current phase and readings every five seconds. The scenario timings are compressed for a walkthrough. Alert review and maintenance outcomes follow the usual dashboard workflow.

#### Review a warning at Helios Dairy

1. Select **HD-102 Pasteurizer Circulation Pump** in Analytics and look for **Elevated risk**.
2. Open **Events**, filter to **ML warning**, and choose **Review warning**. Inspect the score and forecast deadline.
3. Create a work order for the warning and use the same dialog to set its status, record the diagnosis and work performed, and save the outcome. Reopening the warning opens its linked work order.
4. Return to the timeline to see the warning and completed maintenance. A confirmed failure with a recorded time inside the forecast window also shows the warning lead time in minutes.

### ML warning report

**ML Report** lists recorded warnings across all equipment, with the issue time, forecast deadline, and linked work order outcome. **Outcome not recorded** includes warnings without a work order and warnings whose linked work order has an empty outcome.

The summary covers all recorded warnings. Warning time is the interval from issuance to a linked confirmed failure inside its forecast window. The report shows a missing or out-of-window failure time beside its outcome. Use the outcome filter to focus on specific cases. Open **Review warning** to create or update its work order directly from the report. **View readings** opens Analytics on the relevant asset and warning time. The browser's Back button restores the report filter.

## Backend tests

From the project root, install the development dependencies and run the test suite.

```powershell
cd backend
..\.venv\Scripts\python.exe -X utf8 -m pip install -r requirements-dev.txt
..\.venv\Scripts\python.exe -m pytest -q
```

The tests send HTTP requests to FastAPI using a fresh in-memory SQLite database per test. They cover equipment, measurements, MQTT message processing, alerts, work orders, and maintenance history.


## Dashboard tests

From the project root, install the backend test dependencies above. Then use a new terminal at the root.

```powershell
cd frontend
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

Playwright starts the dashboard on port 4173 and an isolated FastAPI server on port 8010. Each browser test starts with an empty SQLite database in memory. The suite covers navigation, equipment management, the alert-to-maintenance workflow, recent and historical readings in Analytics, and telemetry status updates.
