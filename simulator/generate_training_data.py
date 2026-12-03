"""Generate reproducible pump telemetry and labeled prediction windows."""

import argparse
import csv
import sys
from datetime import datetime, timedelta, timezone
from math import sin, tau
from pathlib import Path
from random import Random

# Keep the direct script command available alongside the module entry point.
if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.app.services.failure_features import (
    FEATURE_COLUMNS, LOOKBACK_STEPS, SAMPLE_MINUTES, SENSORS, Reading, features_for_window,
)
STEPS_PER_DAY = 24 * 60 // SAMPLE_MINUTES
HISTORY_STEPS = 3 * STEPS_PER_DAY
DEFAULT_HORIZON_MINUTES = 60
TARGET_COLUMNS = {minutes: f"failure_within_{minutes}m" for minutes in (60, 120)}
START_TIME = datetime(2025, 1, 1, tzinfo=timezone.utc)


def timestamp(step: int) -> str:
    return (START_TIME + timedelta(minutes=step * SAMPLE_MINUTES)).isoformat()


def simulate_readings(rng: Random, failure_step: int | None) -> list[Reading]:
    base_temperature = rng.uniform(54, 68)
    base_vibration = rng.uniform(0.7, 2.0)
    base_power = rng.uniform(2.5, 5.5)
    load_phase = rng.uniform(0, tau)
    heat_gain = rng.uniform(9, 20)
    vibration_gain = rng.uniform(1.7, 3.8)
    wear_duration = rng.randint(120 // SAMPLE_MINUTES, 360 // SAMPLE_MINUTES)
    wear_start = failure_step - wear_duration if failure_step is not None else HISTORY_STEPS
    last_step = failure_step if failure_step is not None else HISTORY_STEPS - 1

    readings = []
    for step in range(last_step + 1):
        load = 0.5 + 0.35 * sin(tau * step / STEPS_PER_DAY + load_phase) + rng.gauss(0, 0.10)
        wear = max(0.0, (step - wear_start) / wear_duration)
        temperature = base_temperature + 13 * load + heat_gain * wear + rng.gauss(0, 0.8)
        vibration = base_vibration + 0.8 * load + vibration_gain * wear + rng.gauss(0, 0.15)
        power = base_power + 2.5 * load + 0.7 * wear + rng.gauss(0, 0.1)
        readings.append((round(temperature, 2), round(max(0.0, vibration), 2), round(max(0.0, power), 2)))

    return readings


def generate_dataset(
    output_dir: Path, asset_count: int, seed: int, horizon_minutes: int = DEFAULT_HORIZON_MINUTES,
) -> None:
    target_column = TARGET_COLUMNS[horizon_minutes]
    horizon_steps = horizon_minutes // SAMPLE_MINUTES
    rng = Random(seed)
    held_out = asset_count // 5
    splits = (
        ("train", asset_count - 2 * held_out),
        ("validation", held_out),
        ("test", held_out),
    )

    with (
        (output_dir / "measurements.csv").open("x", encoding="utf-8", newline="") as measurements_file,
        (output_dir / "failures.csv").open("x", encoding="utf-8", newline="") as failures_file,
        (output_dir / "training.csv").open("x", encoding="utf-8", newline="") as training_file,
    ):
        measurements = csv.writer(measurements_file)
        failures = csv.writer(failures_file)
        training = csv.writer(training_file)
        measurements.writerow(("asset_id", "measured_at", *SENSORS))
        failures.writerow(("asset_id", "failure_occurred_at", "failure_type"))
        training.writerow(("asset_id", "window_end_at", "split", *FEATURE_COLUMNS, target_column))

        next_id = 1
        for split, count in splits:
            asset_ids = range(next_id, next_id + count)
            failing_assets = set(rng.sample(asset_ids, count // 2))
            next_id += count

            for asset_id in asset_ids:
                failure_step = None
                if asset_id in failing_assets:
                    failure_step = rng.randint(STEPS_PER_DAY, HISTORY_STEPS - 1)
                    failures.writerow((asset_id, timestamp(failure_step), "bearing_wear"))

                readings = simulate_readings(rng, failure_step)
                measurements.writerows(
                    (asset_id, timestamp(step), *reading) for step, reading in enumerate(readings)
                )

                # Healthy runs need the full prediction horizon of follow-up for a known label.
                stop_step = len(readings) - horizon_steps if failure_step is None else failure_step
                for step in range(LOOKBACK_STEPS, stop_step):
                    window = readings[step - LOOKBACK_STEPS : step + 1]
                    label = int(failure_step is not None and failure_step <= step + horizon_steps)
                    training.writerow((asset_id, timestamp(step), split, *features_for_window(window), label))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, required=True, help="New directory for the three CSV files")
    parser.add_argument("--assets", type=int, default=30, help="Number of simulated pumps (at least 10)")
    parser.add_argument("--seed", type=int, default=42, help="Random seed for repeatable output")
    parser.add_argument(
        "--horizon-minutes", type=int, choices=tuple(TARGET_COLUMNS), default=DEFAULT_HORIZON_MINUTES,
        help="Minutes ahead to predict a failure (default: %(default)s)",
    )
    args = parser.parse_args()
    if args.assets < 10:
        parser.error("--assets must be at least 10 to give each split healthy and failing pumps")

    try:
        args.output_dir.mkdir(parents=True)
    except FileExistsError:
        parser.error(f"choose a new output directory: {args.output_dir}")

    generate_dataset(args.output_dir, args.assets, args.seed, args.horizon_minutes)
    print(f"Generated measurements.csv, failures.csv, and training.csv in {args.output_dir}")


if __name__ == "__main__":
    main()
