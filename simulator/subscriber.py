import paho.mqtt.client as mqtt
import json

def on_message(client, userdata, message):

    # Convert received bytes into text
    payload = message.payload.decode()

    # Convert JSON text into Python dictionary
    measurement = json.loads(payload)

    print("Received measurement:")
    print(f"Temperature: {measurement['temperature_c']} °C")
    print(f"Vibration: {measurement['vibration_mm_s']} mm/s")
    print(f"Power: {measurement['power_kw']} kW")
    print(f"Measured at: {measurement['measured_at']}")

    print("-" * 40)


# Create an MQTT client
client = mqtt.Client(
    callback_api_version=mqtt.CallbackAPIVersion.VERSION2
)

# Tell the client what to do when a message arrives
client.on_message = on_message

# Connect to the Mosquitto broker
client.connect("localhost", 1883, 60)

# Subscribe to a topic
client.subscribe("smartmaintain/assets/+/telemetry")
print("Waiting for messages...")

# Keep the client running
client.loop_forever()