import csv
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from ml.run_experiment import SAMPLE_INTERVAL, PredictionWindow, evaluate_alarms, read_dataset, select_threshold
from simulator.generate_training_data import generate_dataset


START = datetime(2025, 1, 1, tzinfo=timezone.utc)


class AlarmEvaluationTests(TestCase):
    def test_alarm_episode_is_counted_when_it_starts(self):
        failure = START + timedelta(minutes=65)
        windows = [
            PredictionWindow(1, START + step * SAMPLE_INTERVAL, (), int(step > 0))
            for step in range(5)
        ]

        metrics = evaluate_alarms(windows, [True, True, False, True, True], {1: failure})

        self.assertEqual(metrics.alarm_episodes, 2)
        self.assertEqual(metrics.false_alarms, 1)
        self.assertEqual(metrics.warning_minutes, {1: 50})

    def test_gaps_and_other_assets_start_new_episodes(self):
        windows = [
            PredictionWindow(1, START, (), 0),
            PredictionWindow(1, START + 2 * SAMPLE_INTERVAL, (), 0),
            PredictionWindow(2, START, (), 0),
        ]

        metrics = evaluate_alarms(windows, [True, True, True], {})

        self.assertEqual(metrics.alarm_episodes, 3)
        self.assertEqual(metrics.false_alarms, 3)

    def test_threshold_uses_the_budget_and_prefers_earlier_warnings(self):
        failure = START + timedelta(days=1)
        horizon = timedelta(hours=1)
        windows = []
        for step in range(timedelta(days=1) // SAMPLE_INTERVAL):
            end = START + step * SAMPLE_INTERVAL
            windows.append(PredictionWindow(1, end, (), int(failure - end <= horizon)))
        scores = [0.01] * len(windows)
        scores[5] = scores[7] = 0.50
        first_warning_step = (failure - horizon - START) // SAMPLE_INTERVAL
        scores[first_warning_step] = 0.55
        scores[first_warning_step + 2] = 0.62

        threshold, metrics = select_threshold(windows, scores, {1: failure})

        self.assertEqual(threshold, 0.55)
        self.assertEqual(metrics.false_alarms, 0)
        self.assertEqual(metrics.warning_minutes, {1: 60})



class DatasetHorizonTests(TestCase):
    def test_two_hour_horizon_changes_labels_and_follow_up(self):
        with TemporaryDirectory() as directory:
            one_hour = Path(directory) / "one-hour"
            two_hours = Path(directory) / "two-hours"
            one_hour.mkdir()
            two_hours.mkdir()
            generate_dataset(one_hour, asset_count=10, seed=7)
            generate_dataset(two_hours, asset_count=10, seed=7, horizon_minutes=120)

            _, _, default_minutes = read_dataset(one_hour)
            splits, failures, horizon_minutes = read_dataset(two_hours)
            self.assertEqual(default_minutes, 60)
            self.assertEqual(horizon_minutes, 120)
            for name in ("measurements.csv", "failures.csv"):
                self.assertEqual((one_hour / name).read_bytes(), (two_hours / name).read_bytes())

            windows = splits["test"]
            failed_asset = next(window.asset_id for window in windows if window.asset_id in failures)
            failure = failures[failed_asset]
            labels = {window.ended_at: window.label for window in windows if window.asset_id == failed_asset}
            self.assertEqual(labels[failure - timedelta(minutes=120)], 1)
            self.assertEqual(labels[failure - timedelta(minutes=125)], 0)
            self.assertEqual(max(labels), failure - SAMPLE_INTERVAL)

            healthy_asset = next(window.asset_id for window in windows if window.asset_id not in failures)
            last_window = max(window.ended_at for window in windows if window.asset_id == healthy_asset)
            with (two_hours / "measurements.csv").open(newline="", encoding="utf-8") as file:
                last_reading = max(
                    datetime.fromisoformat(row["measured_at"])
                    for row in csv.DictReader(file)
                    if int(row["asset_id"]) == healthy_asset
                )
            self.assertEqual(last_reading - last_window, timedelta(hours=2))
