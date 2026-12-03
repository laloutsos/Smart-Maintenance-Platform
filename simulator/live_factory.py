"""Register the Helios Dairy demo pumps and publish their live measurements."""

import argparse
import json
import time
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from math import floor
from random import Random
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import paho.mqtt.client as mqtt

from backend.app.services.failure_features import LOOKBACK_STEPS, SAMPLE_INTERVAL, SAMPLE_MINUTES, SENSORS, Reading, sample_bucket
from simulator.generate_training_data import STEPS_PER_DAY, simulate_readings
from simulator.live_scenarios import scenario_reading


PUBLISH_SECONDS = 5


@dataclass(frozen=True)
class Pump:
    name: str
    area: str
    seed: int
    minutes_before_failure: int | None = None

    def asset(self) -> dict[str, str]:
        return {"name": self.name, "asset_type": "Centrifugal pump", "location": f"Helios Dairy / {self.area}"}


PUMPS = (
    Pump("HD-101 Raw Milk Transfer Pump", "Intake bay", 101),
    Pump("HD-102 Pasteurizer Circulation Pump", "Pasteurization line", 102, 45),
    Pump("HD-103 CIP Return Pump", "Cleaning station", 103),
    Pump("HD-104 Chilled Water Pump", "Utilities room", 104, 25),
    Pump("HD-105 Packaging Feed Pump", "Packaging line", 105),
)



SCENARIO_PUMPS = {
    "normal": replace(PUMPS[0], name=f"{PUMPS[0].name} (Normal demo)"),
    "bearing-wear": replace(PUMPS[1], name=f"{PUMPS[1].name} (Bearing wear demo)", minutes_before_failure=None),
    "load-spike": replace(PUMPS[3], name=f"{PUMPS[3].name} (Load spike demo)", minutes_before_failure=None),
}


def request_json(url: str, data: dict | None = None) -> dict:
    body = json.dumps(data).encode("utf-8") if data is not None else None
    request = Request(url, data=body, headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=10) as response:
        return json.load(response)


def ensure_asset(api_url: str, pump: Pump) -> int:
    asset = pump.asset()
    params = urlencode({"search": pump.name, "page_size": 100})
    for item in request_json(f"{api_url}/api/v1/assets/?{params}")["items"]:
        if all(item[key] == value for key, value in asset.items()):
            return item["id"]
    return request_json(f"{api_url}/api/v1/assets/", asset)["id"]


class SensorStream:
    def __init__(self, pump: Pump, asset_id: int, started_at: datetime, scenario: str | None = None):
        self.pump = pump
        self.asset_id = asset_id
        self.started_at = started_at
        self.scenario = scenario
        self.initial_step = STEPS_PER_DAY
        self.profile: list[Reading] = []
        if scenario is None:
            failure_step = None
            if pump.minutes_before_failure is not None:
                failure_step = 2 * STEPS_PER_DAY
                self.initial_step = failure_step - pump.minutes_before_failure // SAMPLE_MINUTES
            self.profile = simulate_readings(Random(pump.seed), failure_step)

    def sample(self, measured_at: datetime) -> tuple[str | None, dict[str, float | str]]:
        elapsed = measured_at - self.started_at
        if self.scenario is None:
            step = self.initial_step + elapsed / SAMPLE_INTERVAL
            index = floor(step)
            fraction = step - index
            before = self.profile[index % len(self.profile)]
            after = self.profile[(index + 1) % len(self.profile)]
            values = tuple(left + fraction * (right - left) for left, right in zip(before, after, strict=True))
            phase = None
        else:
            phase, values = scenario_reading(self.scenario, elapsed.total_seconds())

        reading = {sensor: round(value, 3) for sensor, value in zip(SENSORS, values, strict=True)}
        return phase, {**reading, "measured_at": measured_at.isoformat()}

    def seed_missing_history(self, api_url: str) -> None:
        endpoint = f"{api_url}/api/v1/assets/{self.asset_id}/measurements/"
        for step in range(LOOKBACK_STEPS, -1, -1):
            target = self.started_at - step * SAMPLE_INTERVAL
            params = urlencode({
                "start_at": sample_bucket(target).isoformat(),
                "end_at": target.isoformat(),
                "page_size": 1,
            })
            if not request_json(f"{endpoint}?{params}")["items"]:
                _, reading = self.sample(target)
                request_json(endpoint, reading)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api-url", default="http://127.0.0.1:8000", help="SmartMaintain API base URL")
    parser.add_argument("--scenario", choices=SCENARIO_PUMPS, help="Run a focused scenario on its own demo asset")
    args = parser.parse_args()
    api_url = args.api_url.rstrip("/")

    pumps = (SCENARIO_PUMPS[args.scenario],) if args.scenario else PUMPS
    assets = [(pump, ensure_asset(api_url, pump)) for pump in pumps]
    started_at = datetime.now(timezone.utc).replace(microsecond=0)
    streams = [SensorStream(pump, asset_id, started_at, args.scenario) for pump, asset_id in assets]
    for stream in streams:
        stream.seed_missing_history(api_url)
        print(f"Asset {stream.asset_id}: {stream.pump.name}", flush=True)

    client = mqtt.Client(callback_api_version=mqtt.CallbackAPIVersion.VERSION2)
    client.connect("localhost", 1883, 60)
    client.loop_start()
    mode = args.scenario or "factory"
    print(f"Scenario {mode}: publishing {len(streams)} pump stream(s) every {PUBLISH_SECONDS} seconds.", flush=True)
    try:
        while True:
            if client.is_connected():
                measured_at = datetime.now(timezone.utc)
                for stream in streams:
                    topic = f"smartmaintain/assets/{stream.asset_id}/telemetry"
                    phase, reading = stream.sample(measured_at)
                    client.publish(topic, json.dumps(reading), qos=1)
                    if phase is not None:
                        print(
                            f"{measured_at.isoformat()} {phase}: {reading['temperature_c']} C, "
                            f"{reading['vibration_mm_s']} mm/s, {reading['power_kw']} kW",
                            flush=True,
                        )
                if args.scenario is None:
                    print(f"{measured_at.isoformat()} Published {len(streams)} readings", flush=True)
            time.sleep(PUBLISH_SECONDS)
    except KeyboardInterrupt:
        print("Helios Dairy demo stopped.", flush=True)
    finally:
        client.disconnect()
        client.loop_stop()


if __name__ == "__main__":
    main()
