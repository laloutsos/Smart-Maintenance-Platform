"""Train and evaluate a failure predictor on simulated telemetry."""

import argparse
import csv
import json
from dataclasses import dataclass
from datetime import datetime, timedelta
from math import isfinite
from pathlib import Path
from statistics import median

import sklearn
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from backend.app.services.anomaly_detector import detect_anomalies
from backend.app.services.failure_features import FEATURE_COLUMNS, SAMPLE_INTERVAL, SAMPLE_MINUTES, SENSORS
from simulator.generate_training_data import TARGET_COLUMNS


FALSE_ALARM_BUDGET = 1.0

MODEL_PARAMETERS = {
    "solver": "lbfgs",
    "class_weight": "balanced",
    "C": 1.0,
    "l1_ratio": 0.0,
    "max_iter": 1000,
    "tol": 1e-4,
}
CURRENT_VALUE_INDICES = [FEATURE_COLUMNS.index(f"{sensor}_current") for sensor in SENSORS]


@dataclass(frozen=True)
class PredictionWindow:
    asset_id: int
    ended_at: datetime
    features: tuple[float, ...]
    label: int


@dataclass(frozen=True)
class AlarmMetrics:
    failures: int
    warning_minutes: dict[int, float]
    alarm_episodes: int
    false_alarms: int
    monitored_asset_days: float

    @property
    def false_alarms_per_asset_day(self) -> float:
        return self.false_alarms / self.monitored_asset_days

    def report(self) -> dict:
        return {
            "failures": self.failures,
            "detected_failures": len(self.warning_minutes),
            "alarm_episodes": self.alarm_episodes,
            "false_alarms": self.false_alarms,
            "monitored_asset_days": round(self.monitored_asset_days, 3),
            "false_alarms_per_asset_day": round(self.false_alarms_per_asset_day, 4),
            "median_warning_minutes": median(self.warning_minutes.values()) if self.warning_minutes else None,
            "warning_minutes_by_asset": self.warning_minutes,
        }


def read_timestamp(value: str) -> datetime:
    timestamp = datetime.fromisoformat(value)
    if timestamp.tzinfo is None:
        raise ValueError(f"Expected a timestamp with a timezone: {value}")
    return timestamp


def read_dataset(data_dir: Path) -> tuple[dict[str, list[PredictionWindow]], dict[int, datetime], int]:
    failures = {}
    with (data_dir / "failures.csv").open(newline="", encoding="utf-8") as file:
        for row in csv.DictReader(file):
            asset_id = int(row["asset_id"])
            if asset_id in failures:
                raise ValueError(f"Expected at most one simulated failure per asset: {asset_id}")
            failures[asset_id] = read_timestamp(row["failure_occurred_at"])

    splits = {"train": [], "validation": [], "test": []}
    asset_splits = {}
    seen_windows = set()
    with (data_dir / "training.csv").open(newline="", encoding="utf-8") as file:
        reader = csv.DictReader(file)
        columns = reader.fieldnames or []
        horizons = [minutes for minutes, column in TARGET_COLUMNS.items() if column in columns]
        if len(horizons) != 1:
            raise ValueError("Expected exactly one target column: " + " or ".join(TARGET_COLUMNS.values()))
        horizon_minutes = horizons[0]
        target_column = TARGET_COLUMNS[horizon_minutes]
        horizon = timedelta(minutes=horizon_minutes)

        for row in reader:
            split = row["split"]
            asset_id = int(row["asset_id"])
            end = read_timestamp(row["window_end_at"])
            features = tuple(float(row[column]) for column in FEATURE_COLUMNS)
            label = int(row[target_column])
            failure = failures.get(asset_id)

            if split not in splits:
                raise ValueError(f"Unknown dataset split: {split}")
            if asset_splits.setdefault(asset_id, split) != split:
                raise ValueError(f"Asset {asset_id} appears in multiple splits")
            if (asset_id, end) in seen_windows:
                raise ValueError(f"Duplicate prediction window for asset {asset_id} at {end}")
            if not all(map(isfinite, features)):
                raise ValueError(f"Non-finite features for asset {asset_id} at {end}")
            if failure is not None and end >= failure:
                raise ValueError(f"Prediction window includes the failure for asset {asset_id} at {end}")
            expected = int(failure is not None and failure - end <= horizon)
            if label != expected:
                raise ValueError(f"Incorrect failure label for asset {asset_id} at {end}")

            seen_windows.add((asset_id, end))
            splits[split].append(PredictionWindow(asset_id, end, features, label))

    if failures.keys() - asset_splits.keys():
        raise ValueError("A simulated failure has no prediction windows")
    for split, windows in splits.items():
        if {window.label for window in windows} != {0, 1}:
            raise ValueError(f"The {split} split must contain both labels")
        windows.sort(key=lambda window: (window.asset_id, window.ended_at))

    return splits, failures, horizon_minutes


def evaluate_alarms(
    windows: list[PredictionWindow],
    alarms: list[bool],
    failures: dict[int, datetime],
) -> AlarmMetrics:
    """Count the start of each alarm episode in asset and time order."""
    previous_alarm = None
    warning_minutes = {}
    alarm_episodes = 0
    false_alarms = 0
    for window, active in zip(windows, alarms, strict=True):
        if not active:
            previous_alarm = None
            continue

        continuing = (
            previous_alarm is not None
            and previous_alarm.asset_id == window.asset_id
            and window.ended_at - previous_alarm.ended_at == SAMPLE_INTERVAL
        )
        previous_alarm = window
        if continuing:
            continue

        alarm_episodes += 1
        if window.label:
            lead = failures[window.asset_id] - window.ended_at
            warning_minutes.setdefault(window.asset_id, lead.total_seconds() / 60)
        else:
            false_alarms += 1

    monitored_ids = {window.asset_id for window in windows}
    return AlarmMetrics(
        failures=len(monitored_ids & failures.keys()),
        warning_minutes=warning_minutes,
        alarm_episodes=alarm_episodes,
        false_alarms=false_alarms,
        monitored_asset_days=len(windows) * SAMPLE_MINUTES / (24 * 60),
    )


def select_threshold(
    windows: list[PredictionWindow],
    scores: list[float],
    failures: dict[int, datetime],
) -> tuple[float, AlarmMetrics]:
    candidates = []
    # The final candidate disables alarms even if the classifier returns 1.0.
    for step in range(102):
        threshold = step / 100
        metrics = evaluate_alarms(windows, [score >= threshold for score in scores], failures)
        if metrics.false_alarms_per_asset_day <= FALSE_ALARM_BUDGET:
            candidates.append((threshold, metrics))

    def rank(candidate: tuple[float, AlarmMetrics]) -> tuple[int, int, float, float]:
        threshold, metrics = candidate
        leads = metrics.warning_minutes.values()
        return (len(leads), -metrics.false_alarms, median(leads) if leads else 0, threshold)

    return max(candidates, key=rank)


def configured_rule_alarm(window: PredictionWindow) -> bool:
    measurements = {
        sensor: window.features[index]
        for sensor, index in zip(SENSORS, CURRENT_VALUE_INDICES, strict=True)
    }
    return bool(detect_anomalies(measurements))


def run_experiment(data_dir: Path, model_output: Path | None = None) -> dict:
    splits, failures, horizon_minutes = read_dataset(data_dir)
    train = splits["train"]
    validation = splits["validation"]
    test = splits["test"]

    model = make_pipeline(StandardScaler(), LogisticRegression(**MODEL_PARAMETERS))
    model.fit([window.features for window in train], [window.label for window in train])
    validation_scores = model.predict_proba([window.features for window in validation])[:, 1].tolist()
    threshold, validation_metrics = select_threshold(validation, validation_scores, failures)

    test_scores = model.predict_proba([window.features for window in test])[:, 1].tolist()
    model_metrics = evaluate_alarms(test, [score >= threshold for score in test_scores], failures)
    rule_metrics = evaluate_alarms(test, [configured_rule_alarm(window) for window in test], failures)

    if model_output is not None:
        scaler, classifier = model.steps[0][1], model.steps[1][1]
        artifact = {
            "name": "Logistic regression",
            "horizon_minutes": horizon_minutes,
            "threshold": threshold,
            "intercept": float(classifier.intercept_[0]),
            "terms": {
                name: {"mean": float(mean), "scale": float(scale), "coefficient": float(weight)}
                for name, mean, scale, weight in zip(
                    FEATURE_COLUMNS, scaler.mean_, scaler.scale_, classifier.coef_[0], strict=True,
                )
            },
        }
        with model_output.open("x", encoding="utf-8") as file:
            json.dump(artifact, file, indent=2)
            file.write("\n")

    return {
        "dataset": str(data_dir),
        "scikit_learn_version": sklearn.__version__,
        "prediction_horizon_minutes": horizon_minutes,
        "features": FEATURE_COLUMNS,
        "model_parameters": MODEL_PARAMETERS,
        "standardized_coefficients": dict(zip(FEATURE_COLUMNS, model[-1].coef_[0].tolist(), strict=True)),
        "splits": {
            name: {
                "assets": len({window.asset_id for window in windows}),
                "windows": len(windows),
                "positive_windows": sum(window.label for window in windows),
            }
            for name, windows in splits.items()
        },
        "validation": {
            "false_alarm_budget_per_asset_day": FALSE_ALARM_BUDGET,
            "selected_threshold": threshold,
            "logistic_regression": validation_metrics.report(),
        },
        "test": {
            "logistic_regression": model_metrics.report(),
            "app_threshold_rules": rule_metrics.report(),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, required=True, help="Directory created by the dataset generator")
    parser.add_argument("--report", type=Path, help="Optional path for a new JSON metrics report")
    parser.add_argument("--model-output", type=Path, help="Optional path for a new live inference model")
    args = parser.parse_args()

    try:
        report = json.dumps(run_experiment(args.data_dir, args.model_output), indent=2)
        if args.report is not None:
            with args.report.open("x", encoding="utf-8") as file:
                file.write(report + "\n")
    except (OSError, ValueError, KeyError) as error:
        parser.error(str(error))

    print(report)


if __name__ == "__main__":
    main()
