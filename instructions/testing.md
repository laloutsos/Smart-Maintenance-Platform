# SmartMaintain testing guide

SmartMaintain has 55 backend test cases and eight browser tests. The backend suite checks API responses, stored records, and telemetry processing. The browser suite opens the React dashboard and follows the same steps a technician takes through the application.

## Run the tests

Use PowerShell from the project root. For a fresh checkout, create the Python virtual environment with `python -m venv .venv`.

### Backend

```powershell
cd backend
..\.venv\Scripts\python.exe -X utf8 -m pip install -r requirements-dev.txt
..\.venv\Scripts\python.exe -m pytest -q
```

The [development requirements](../backend/requirements-dev.txt) install the application dependencies, pytest, and the HTTP client used by FastAPI's `TestClient`. To run just the work-order tests, stay in `backend` and run the following.

```powershell
..\.venv\Scripts\python.exe -m pytest -v tests/test_work_orders.py
```

### Dashboard

Install the backend development requirements first. Then open a terminal at the project root and run the following.

```powershell
cd frontend
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

Playwright uses its installed Chromium by default. To use an existing Google Chrome installation, set `$env:SMARTMAINTAIN_BROWSER_CHANNEL = "chrome"` in the same terminal before running the browser suite.

From `frontend`, run a single scenario by matching part of its test name. Add `--headed` when you want to watch the browser.

```powershell
npm.cmd run test:e2e -- -g "analytics switches" --headed
```

## How the backend tests work

A *fixture* prepares a test dependency, such as a database, an HTTP client, or an example asset. pytest uses the names of the arguments in a test function to resolve the fixtures it needs.

1. [`tests/support.py`](../backend/tests/support.py) imports the application with a SQLite database URL and provides a factory for in-memory test databases. Each database uses a shared connection for requests handled by different threads, enables SQLite foreign-key checks, and creates its tables from the SQLAlchemy models.
2. [`tests/conftest.py`](../backend/tests/conftest.py) creates a fresh database for each test that needs one. The `client` fixture temporarily replaces FastAPI's normal `get_db` dependency with a session backed by that database. `TestClient` sends requests directly to the application in the Python process.
3. The `make_asset` fixture registers equipment through the real `POST /api/v1/assets/` endpoint. `asset_id` provides one registered asset. `alert_id` inserts a warning alert directly for tests that need one. The normal application receives alerts through telemetry processing.
4. The test exercises a route or service, then uses `assert` to compare the result with the expected behavior. On teardown, the dependency override is restored and the temporary database is disposed.

### Read a backend test step by step

In [`test_delete_asset_preserves_linked_measurement`](../backend/tests/test_assets.py), pytest first supplies `client` and `asset_id`. The test posts a reading for that asset and expects `201 Created`. It then attempts to delete the asset and expects `409 Conflict` with an explanation about the linked measurements. Finally, it reads the asset and the measurements again. The asset must still be readable and the returned measurement must have the same ID as the one that was created. Those last checks confirm that the rejected operation preserved both records.

### Backend coverage by file

| Test file | Cases | What is verified |
| --- | ---: | --- |
| [`test_dashboard.py`](../backend/tests/test_dashboard.py) | 2 | Overview counts start at zero and include matching records beyond the first page of each list. |
| [`test_assets.py`](../backend/tests/test_assets.py) | 12 | An asset with no history can be deleted. Measurements, alerts, and work orders each prevent deletion and stay accessible. Search ignores case, combines filters, and returns the correct page. Editing preserves the asset ID and updates search results. Blank required fields are rejected. Telemetry status covers missing readings, the five-minute boundary, time zones, backfilled and future-dated readings, and recovery after a fresh reading. |
| [`test_measurements.py`](../backend/tests/test_measurements.py) | 7 | The health endpoint responds. Readings are scoped to one asset, sorted newest first, and paginated. Historical readings support inclusive time windows and ascending ordering. Negative vibration, negative power, and a non-finite temperature each return `422`. Reading from or posting to an unknown asset returns `404`. |
| [`test_alerts.py`](../backend/tests/test_alerts.py) | 2 | An unsupported status returns `422` and preserves the existing status. Reading or updating an unknown alert returns `404`. |
| [`test_telemetry.py`](../backend/tests/test_telemetry.py) | 6 | Four input sets check threshold boundaries and severity. The ingestion scenario checks alert grouping, occurrence counts, automatic work orders, priority escalation, and a new incident after resolution. Invalid readings and messages for an unknown asset leave the lists empty. |
| [`test_work_orders.py`](../backend/tests/test_work_orders.py) | 10 | An alert accepts one linked work order. The API rejects an alert from another asset. Combined listing filters return the matching order. Completion supports an optional outcome. A confirmed failure appears in history, and later note edits preserve its timestamp and completion time. Invalid failure times are rejected, and switching to preventive maintenance clears the old failure time. |
| [`test_maintenance_history.py`](../backend/tests/test_maintenance_history.py) | 1 | Only completed orders appear, the latest comes first, and pagination works. The endpoint returns the nearest qualifying readings from the same asset around completion. |
| [`test_timeline.py`](../backend/tests/test_timeline.py) | 7 | Timeline events combine alerts, timestamped failures, and completed orders for one asset. The tests cover deterministic pagination, inclusive time bounds, an empty history, and validation of the time windows shared with measurements. |
| [`test_failure_predictions.py`](../backend/tests/test_failure_predictions.py) | 4 | Live predictions score a complete hour of telemetry, ignore future readings, and report incomplete or stale history, unsupported equipment, and a missing model. |
| [`test_prediction_warnings.py`](../backend/tests/test_prediction_warnings.py) | 2 | Consecutive elevated readings form one warning. A delayed packet preserves the warning, and an eligible linked failure displays the correct lead time. |
| [`test_ml_report.py`](../backend/tests/test_ml_report.py) | 2 | The empty report has zero totals. Totals span all pages, pending outcomes include unlinked warnings, and only confirmed failures within the forecast contribute to warning time. |

A parametrized test runs the same assertions with several inputs. For example, the measurement validation function contributes three cases because pytest gives it three separate invalid readings.

### How telemetry is exercised

[`test_telemetry.py`](../backend/tests/test_telemetry.py) checks the threshold rules directly with `detect_anomalies`. It includes readings exactly on a threshold because the detector uses a strict greater-than comparison. A temperature of 90 degrees Celsius crosses the warning threshold and is classified as a warning when it equals the high threshold.

For the ingestion checks, `telemetry_message` builds an MQTT-shaped object with a topic such as `smartmaintain/assets/1/telemetry` and UTF-8 JSON bytes. The `publish` fixture points the subscriber's session factory at the temporary database and calls the real [`on_message` handler](../backend/app/services/mqtt_subscriber.py). The test then uses the API to inspect what was saved.

The main telemetry scenario moves a pump from warning to high and critical readings. It verifies that repeated anomalies update the same active alert, that the linked work order escalates to critical, and that resolving the alert allows a later reading to open a new incident. The entry point that connects to Mosquitto runs when the subscriber module is launched as a script. These tests exercise incoming messages at the callback boundary.

### How maintenance history is exercised

The history test creates two completed orders with fixed dates and one open order. It seeds readings on both sides of the recent completion, including one at the completion time and one exactly 24 hours after it. A reading from another asset lands closer to the completion time, which makes the test sensitive to a missing asset filter.

Page one must contain the most recent completed order and the matching readings. Page two must contain the earlier completed order with empty reading fields because the seeded readings fall outside its window. The order used for history is completion time, and the reading window is up to 24 hours on each side.

## Live simulator scenarios

Run `python -m unittest simulator.test_live_scenarios` from the project root. The tests check stable operation, rising temperature and vibration during bearing wear, and a temporary power warning followed by recovery.

## How the browser tests work

[`playwright.config.ts`](../frontend/playwright.config.ts) starts Vite on port `4173` and an isolated FastAPI server on port `8010`. It sets `VITE_API_URL` for the test frontend so the browser sends its requests to that server. The English locale and UTC browser timezone make time and number formatting predictable.

The test server in [`browser_app.py`](../backend/tests/browser_app.py) mounts the real FastAPI app and replaces its database session dependency. It also exposes two routes for setting up browser tests.

| Test route | Role |
| --- | --- |
| `POST /__tests__/reset` | Replaces the in-memory database with a fresh one. Playwright calls it before each test. |
| `POST /__tests__/telemetry/{asset_id}` | Converts a reading into a test message and passes it to the real MQTT callback. |

The browser tests use one Playwright worker because they share a test server. A lock serializes access to its single SQLite connection. Each test starts with its own empty data set, and the application uses its normal routes for the actions performed in the dashboard.

### The eight browser scenarios

1. **Navigation.** Open a direct link to Work Orders, check the selected menu item, and verify that the Assets view is absent. Switch to Alerts, then use browser Back and reload to confirm that the address restores the right view.
2. **Equipment management.** Start with an empty inventory at a viewport width of 390 pixels. Add an asset, find it by location, edit its name and location, and verify that the old search stops matching. Cancel deletion once, then confirm it and check that the inventory becomes empty again.
3. **Alert to maintenance history.** Send a warning reading through the test telemetry route. Open the alert, move it to in progress, and create its linked work order. Complete the order with a confirmed failure, a failure date, a diagnosis, and a record of the work performed. Check that the open work order count increases when the order is created and drops when it is completed. Open the asset's History tab and check the saved outcome, work performed, and corresponding reading. Try to delete the asset and check that the dashboard shows the history protection error.
4. **Analytics.** Create two assets and give the first one two readings. Check the latest value and the reading count. Switch to an asset with an empty chart, save a new reading through the API, click Refresh, and check that the new value appears.
5. **Event timeline.** Record a failure with readings at the event, at the edges of its two-hour window, and just outside that window. Add 31 newer readings. Select the failure and check that the chart marks the event and shows the five readings in its window, counting the reading at the event only once. Select the maintenance completion to check an empty window, then switch back to the latest readings.

6. **Telemetry status.** Start with a machine showing **No readings**. Store an old reading and advance the browser clock to trigger a refresh, then check **Stale** in the Assets search results and Analytics. Send a new reading through the test MQTT route and verify that both views update to **Recent**.
7. **ML warning to maintenance.** Seed an hour of pump readings and publish an elevated reading. On a narrow viewport, open a pending warning in Analytics from ML Report. Verify that reload restores the warning and Back restores the report filter. Create and complete the linked work order in the report, then check the recorded outcome and maintenance event.
8. **Overview shortcuts.** Follow all four cards to the matching lists. Verify that operational assets, active alerts and unfinished work orders retain their filters through reload or browser Back.

The scenarios live in [`dashboard.spec.ts`](../frontend/tests/dashboard.spec.ts). Playwright finds controls by their labels or accessible roles, such as a button named **Save changes**. Its assertions wait for the expected state, which matters when a form saves or a search fetches results asynchronously.

## Continuous integration

The [CI workflow](../.github/workflows/ci.yml) runs on pushes and pull requests. The **Actions** tab shows three independent jobs on Ubuntu.

| Job | What it runs |
| --- | --- |
| Backend tests | Installs the backend development requirements under Python 3.13 and runs pytest. |
| Frontend build and lint | Installs the locked dependencies under Node.js 22, then runs the build and linter. |
| Browser tests | Creates the Python virtual environment used by the test API, installs Chromium and its Linux dependencies, and runs Playwright. |

The browser job uses the same isolated FastAPI server and SQLite setup as the local tests. If the job fails and Playwright produces results, download the **playwright-results** artifact from the workflow run. Traces and error details are retained for seven days.

## Reading a failure

- **pytest.** Start with the failed test name and assertion. A test that expected `409` and received `204` points to a different API behavior than a test that received the correct response but found the asset missing afterward. Run the affected file with `-v` or use `-k` to select one scenario by name.
- **Playwright.** Read the test step and the locator shown in the failure. If the element could not be found, check the active page or dialog and the expected label. If the element was found, compare its actual text or value with the assertion. The configuration keeps a trace on failure in `frontend/test-results/`. Run `npx.cmd playwright show-trace` from `frontend` followed by the path to the reported `trace.zip` to inspect the screen and requests step by step.
- **Server startup.** The test run needs free ports `4173` and `8010`, the project Python virtual environment, the frontend dependencies, and a browser. If Playwright stops before the first test, check its web server output first.
