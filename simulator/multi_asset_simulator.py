
import json
import random
import time
from datetime import datetime, timezone

import paho.mqtt.client as mqtt


# MQTT configuration
BROKER = "localhost"
PORT = 1883

# Assets that will be simulated
ASSET_IDS = [1, 2, 3, 4, 5]

# Create MQTT client
client = mqtt.Client(
    callback_api_version=mqtt.CallbackAPIVersion.VERSION2
)

# Connect to Mosquitto
client.connect(BROKER, PORT, 60)
client.loop_start()

print("Multi-Asset Simulator started!")

try:
    while True:

        for asset_id in ASSET_IDS:

            # Generate sensor measurements
            measurement = {
                "temperature_c": round(random.uniform(50, 120), 1),
                "vibration_mm_s": round(random.uniform(0.5, 5.0), 2),
                "power_kw": round(random.uniform(2.0, 8.0), 2),
                "measured_at": datetime.now(timezone.utc).isoformat()
            }

            # Create MQTT topic for this asset
            topic = f"smartmaintain/assets/{asset_id}/telemetry"

            # Publish measurement
            client.publish(
                topic,
                json.dumps(measurement)
            )

            print(f"Asset {asset_id}: {measurement}")

        print("-" * 50)

        # Wait 5 seconds before the next cycle
        time.sleep(5)

except KeyboardInterrupt:
    print("Simulator stopped.")

finally:
    client.loop_stop()
    client.disconnect()
