
# Thresholds for sensor measurements

MAX_TEMPERATURE = 80.0
MAX_VIBRATION = 5.0
MAX_POWER = 8.0


def detect_anomalies(measurement):

    anomalies = []

    # Check temperature
    if measurement["temperature_c"] > MAX_TEMPERATURE:
        anomalies.append({
            "sensor": "temperature",
            "value": measurement["temperature_c"],
            "threshold": MAX_TEMPERATURE,
            "message": "High temperature detected"
        })

    # Check vibration
    if measurement["vibration_mm_s"] > MAX_VIBRATION:
        anomalies.append({
            "sensor": "vibration",
            "value": measurement["vibration_mm_s"],
            "threshold": MAX_VIBRATION,
            "message": "High vibration detected"
        })

    # Check power consumption
    if measurement["power_kw"] > MAX_POWER:
        anomalies.append({
            "sensor": "power",
            "value": measurement["power_kw"],
            "threshold": MAX_POWER,
            "message": "High power consumption detected"
        })

    return anomalies
