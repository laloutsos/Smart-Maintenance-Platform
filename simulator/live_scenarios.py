"""Deterministic sensor changes for the interactive Helios Dairy demo."""

from math import sin, tau

from backend.app.services.failure_features import Reading


BASELINE_SECONDS = 20
WEAR_RAMP_SECONDS = 120
LOAD_RISE_SECONDS = 20
LOAD_PEAK_SECONDS = 30
LOAD_RECOVERY_SECONDS = 30


def scenario_reading(scenario: str, elapsed: float) -> tuple[str, Reading]:
    if scenario not in ("normal", "bearing-wear", "load-spike"):
        raise ValueError(f"Unknown scenario: {scenario}")

    drift = sin(tau * elapsed / 90)
    temperature, vibration, power = 63 + 0.6 * drift, 1.55 + 0.06 * drift, 4.4 + 0.06 * drift
    elapsed_event = elapsed - BASELINE_SECONDS
    if scenario == "normal" or elapsed_event <= 0:
        return "Normal operation", (temperature, vibration, power)

    if scenario == "bearing-wear":
        wear = min(elapsed_event / WEAR_RAMP_SECONDS, 1.0)
        phase = "Bearing wear increasing" if wear < 1 else "Worn bearing"
        return phase, (temperature + 24 * wear, vibration + 5.2 * wear, power + 0.25 * wear)

    recovery_start = LOAD_RISE_SECONDS + LOAD_PEAK_SECONDS
    if elapsed_event < LOAD_RISE_SECONDS:
        phase, load = "Load rising", elapsed_event / LOAD_RISE_SECONDS
    elif elapsed_event < recovery_start:
        phase, load = "Peak load", 1.0
    elif elapsed_event < recovery_start + LOAD_RECOVERY_SECONDS:
        phase, load = "Load recovering", 1 - (elapsed_event - recovery_start) / LOAD_RECOVERY_SECONDS
    else:
        phase, load = "Normal operation", 0.0

    return phase, (temperature + 4.5 * load, vibration + 0.45 * load, power + 4.0 * load)
