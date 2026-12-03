import json
from datetime import datetime
from app.services.alert_service import process_anomaly


from app.database import SessionLocal
from app.models.asset import Asset
from app.models.sensor_measurement import SensorMeasurement
from app.services.anomaly_detector import detect_anomalies
from app.services.prediction_warnings import record_prediction_warning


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
        asset = db.get(Asset, asset_id, with_for_update=True)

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

        anomalies = detect_anomalies(measurement)

        for anomaly in anomalies:

            alert, work_order, is_new = process_anomaly(
                db,
                asset_id,
                anomaly
            )

            if is_new:
                print(f"New Alert created: {alert.id}")

            else:
                print(f"Existing Alert updated: {alert.id}")
                print(f"Occurrences: {alert.occurrence_count}")

            print(f"Severity: {alert.severity}")

            if work_order is not None:
                print(
                    f"Automatic Work Order created: "
                    f"{work_order.title}"
                )

        record_prediction_warning(db, asset, new_measurement)

        # Commit measurement, alerts, and prediction history together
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


def main():
    import paho.mqtt.client as mqtt

    client = mqtt.Client(callback_api_version=mqtt.CallbackAPIVersion.VERSION2)
    client.on_message = on_message
    client.connect("localhost", 1883, 60)
    client.subscribe("smartmaintain/assets/+/telemetry")
    print("Waiting for messages from all assets...")
    client.loop_forever()


if __name__ == "__main__":
    main()
