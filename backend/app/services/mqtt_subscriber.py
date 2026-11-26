import json
from datetime import datetime

import paho.mqtt.client as mqtt

from app.database import SessionLocal
from app.models.asset import Asset
from app.models.sensor_measurement import SensorMeasurement
from app.models.alert import Alert
from app.services.anomaly_detector import detect_anomalies
from app.services.work_order_service import (
    create_work_order_from_alert
)


def on_message(client, userdata, message):

    db = SessionLocal()

    try:
        # Convert received bytes into a Python dictionary
        payload = message.payload.decode()
        measurement = json.loads(payload)

        # Extract asset ID from the MQTT topic
        # Example: smartmaintain/assets/2/telemetry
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
        db.flush()

        # Check measurement for anomalies
        anomalies = detect_anomalies(measurement)

        # Save detected anomalies as alerts
        for anomaly in anomalies:
            new_alert = Alert(
                asset_id=asset_id,
                sensor=anomaly["sensor"],
                value=anomaly["value"],
                threshold=anomaly["threshold"],
                message=anomaly["message"],
                severity=anomaly.get("severity", "warning"),
                status="open"
            )

            db.add(new_alert)

            # Generate database ID for the new alert
            db.flush()

            # Automatically create a work order if necessary
            work_order = create_work_order_from_alert(
                db,
                new_alert
            )

            if work_order is not None:
                print(
                    f"Automatic Work Order created: "
                    f"{work_order.title}"
                )

        # Commit measurement and alerts together
        db.commit()
        db.refresh(new_measurement)

        print("Measurement saved successfully!")
        print(f"Database ID: {new_measurement.id}")
        print(f"Asset ID: {asset_id}")
        print(f"Temperature: {new_measurement.temperature_c} °C")
        print(f"Vibration: {new_measurement.vibration_mm_s} mm/s")
        print(f"Power: {new_measurement.power_kw} kW")

        if anomalies:
            print(f"WARNING: {len(anomalies)} anomaly/ies detected!")
            print(f"Alerts saved successfully for Asset {asset_id}.")

            for anomaly in anomalies:
                print(f"Sensor: {anomaly['sensor']}")
                print(f"Value: {anomaly['value']}")
                print(f"Threshold: {anomaly['threshold']}")
                print(f"Message: {anomaly['message']}")
        else:
            print("No anomalies detected.")

        print("-" * 40)

    except Exception as error:
        db.rollback()
        print(f"Error processing measurement: {error}")

    finally:
        db.close()


# Create MQTT client
client = mqtt.Client(
    callback_api_version=mqtt.CallbackAPIVersion.VERSION2
)

client.on_message = on_message

# Connect to Mosquitto
client.connect("localhost", 1883, 60)

# Subscribe to telemetry from ALL assets
client.subscribe("smartmaintain/assets/+/telemetry")

print("Waiting for messages from all assets...")

client.loop_forever()