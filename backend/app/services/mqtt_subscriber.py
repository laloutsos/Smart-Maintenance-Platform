
import json
from datetime import datetime

import paho.mqtt.client as mqtt

from app.database import SessionLocal
from app.models.asset import Asset
from app.models.sensor_measurement import SensorMeasurement


def on_message(client, userdata, message):

    db = SessionLocal()

    try:
        # Convert received bytes into a Python dictionary
        payload = message.payload.decode()
        measurement = json.loads(payload)

        # Extract asset ID from the MQTT topic
        # Example: smartmaintain/assets/1/telemetry
        topic_parts = message.topic.split("/")
        asset_id = int(topic_parts[2])

        # Check that the asset exists
        asset = db.get(Asset, asset_id)

        if asset is None:
            print(f"Asset {asset_id} not found!")
            return

        # Create a database measurement object
        new_measurement = SensorMeasurement(
            asset_id=asset_id,
            temperature_c=measurement["temperature_c"],
            vibration_mm_s=measurement["vibration_mm_s"],
            power_kw=measurement["power_kw"]
        )

        # Handle measurement timestamp if provided
        if measurement.get("measured_at"):
            new_measurement.measured_at = datetime.fromisoformat(
                measurement["measured_at"].replace("Z", "+00:00")
            )

        # Save measurement to PostgreSQL
        db.add(new_measurement)
        db.commit()
        db.refresh(new_measurement)

        print("Measurement saved successfully!")
        print(f"Database ID: {new_measurement.id}")
        print(f"Asset ID: {new_measurement.asset_id}")
        print(f"Temperature: {new_measurement.temperature_c} °C")
        print(f"Vibration: {new_measurement.vibration_mm_s} mm/s")
        print(f"Power: {new_measurement.power_kw} kW")
        print("-" * 40)

    except Exception as error:
        db.rollback()
        print(f"Error saving measurement: {error}")

    finally:
        db.close()


# Create MQTT client
client = mqtt.Client(
    callback_api_version=mqtt.CallbackAPIVersion.VERSION2
)

client.on_message = on_message

# Connect to Mosquitto
client.connect("localhost", 1883, 60)

# Subscribe to telemetry topic
client.subscribe("smartmaintain/assets/1/telemetry")

print("Waiting for messages...")

client.loop_forever()
