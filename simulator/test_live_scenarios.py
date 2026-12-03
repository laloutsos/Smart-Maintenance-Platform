from unittest import TestCase

from backend.app.services.anomaly_detector import detect_anomalies
from backend.app.services.failure_features import SENSORS
from simulator.live_scenarios import (
    BASELINE_SECONDS, LOAD_PEAK_SECONDS, LOAD_RECOVERY_SECONDS, LOAD_RISE_SECONDS,
    WEAR_RAMP_SECONDS, scenario_reading,
)


def anomalies(reading):
    return detect_anomalies(dict(zip(SENSORS, reading, strict=True)))


class LiveScenarioTests(TestCase):
    def test_normal_operation_has_no_sensor_alerts(self):
        for elapsed in range(-3600, 181, 5):
            phase, reading = scenario_reading("normal", elapsed)
            self.assertEqual(phase, "Normal operation")
            self.assertEqual(anomalies(reading), [])

    def test_bearing_wear_builds_temperature_and_vibration(self):
        _, baseline = scenario_reading("bearing-wear", BASELINE_SECONDS)
        midpoint, worsening = scenario_reading("bearing-wear", BASELINE_SECONDS + WEAR_RAMP_SECONDS / 2)
        final, worn = scenario_reading("bearing-wear", BASELINE_SECONDS + WEAR_RAMP_SECONDS)
        self.assertEqual(midpoint, "Bearing wear increasing")
        self.assertEqual(final, "Worn bearing")
        self.assertLess(baseline[0], worsening[0])
        self.assertLess(worsening[0], worn[0])
        self.assertLess(baseline[1], worsening[1])
        self.assertLess(worsening[1], worn[1])
        self.assertIn(("vibration", "high"), [(item["sensor"], item["severity"]) for item in anomalies(worn)])

    def test_load_spike_returns_to_baseline_after_the_power_alert(self):
        peak_start = BASELINE_SECONDS + LOAD_RISE_SECONDS
        recovery_start = peak_start + LOAD_PEAK_SECONDS
        recovered_at = recovery_start + LOAD_RECOVERY_SECONDS
        phase, peak = scenario_reading("load-spike", peak_start)
        self.assertEqual(phase, "Peak load")
        self.assertEqual([(item["sensor"], item["severity"]) for item in anomalies(peak)], [("power", "warning")])
        self.assertEqual(scenario_reading("load-spike", recovery_start)[0], "Load recovering")
        self.assertEqual(scenario_reading("load-spike", recovered_at), scenario_reading("normal", recovered_at))
