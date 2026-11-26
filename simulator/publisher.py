import random
import time
import json

import paho.mqtt.client as mqtt

from datetime import datetime, timezone


# Create an MQTT client
client = mqtt.Client(
    callback_api_version=mqtt.CallbackAPIVersion.VERSION2
)

# Connect to Mosquitto
client.connect("localhost", 1883, 60)

# Start MQTT communication
client.loop_start()

try:
    for measurement_number in range(1, 6):

        # Generate sensor measurements
        measurement = {
            "temperature_c": round(random.uniform(50, 80), 1),
            "vibration_mm_s": round(random.uniform(1, 6), 2),
            "power_kw": round(random.uniform(2, 5), 2),
            "measured_at": datetime.now(timezone.utc).isoformat()
        }

        # Convert dictionary to JSON
        message = json.dumps(measurement)

        # Publish JSON message
        client.publish(
            "smartmaintain/assets/1/telemetry",
            message
        )

        print(f"Measurement {measurement_number} sent:")
        print(message)

        time.sleep(2)

finally:
    client.loop_stop()
    client.disconnect()