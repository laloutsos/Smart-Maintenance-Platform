
import random
import time
from datetime import datetime, timezone

import json



for measurement_number in range(1, 6):

    measurement = {
        "temperature_c": round(random.uniform(50, 80), 1),
        "vibration_mm_s": round(random.uniform(1, 6), 2),
        "power_kw": round(random.uniform(2, 5), 2),
        "measured_at": datetime.now(timezone.utc).isoformat()
    }

    message = json.dumps(measurement)

    print("JSON message:")
    print(message)

    #print(f"Measurement {measurement_number}")
    #print(measurement)
    print("-" * 40)

    time.sleep(2)
