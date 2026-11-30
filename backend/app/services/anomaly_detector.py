SENSOR_THRESHOLDS = {
    "temperature": {
        "measurement_key": "temperature_c",
        "warning": 80.0,
        "high": 90.0,
        "critical": 95.0
    },
    "vibration": {
        "measurement_key": "vibration_mm_s",
        "warning": 5.0,
        "high": 6.0,
        "critical": 7.0
    },
    "power": {
        "measurement_key": "power_kw",
        "warning": 8.0,
        "high": 9.0,
        "critical": 10.0
    }
}


def detect_anomalies(measurement):

    anomalies = []

    for sensor, rules in SENSOR_THRESHOLDS.items():

        value = measurement[rules["measurement_key"]]

        severity = None
        threshold = None

        if value > rules["critical"]:
            severity = "critical"
            threshold = rules["critical"]

        elif value > rules["high"]:
            severity = "high"
            threshold = rules["high"]

        elif value > rules["warning"]:
            severity = "warning"
            threshold = rules["warning"]

        if severity is None:
            continue

        message = {
            "warning": f"High {sensor} detected",
            "high": f"Very high {sensor} detected",
            "critical": f"Critical {sensor} detected"
        }

        anomalies.append({
            "sensor": sensor,
            "value": value,
            "threshold": threshold,
            "severity": severity,
            "message": message[severity]
        })

    return anomalies