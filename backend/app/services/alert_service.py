from datetime import datetime, timezone

from app.models.alert import Alert
from app.services.work_order_service import (
    create_work_order_from_alert
)


SEVERITY_RANK = {
    "warning": 1,
    "high": 2,
    "critical": 3
}


def process_anomaly(db, asset_id, anomaly):

    # Look for an existing active alert
    existing_alert = (
        db.query(Alert)
        .filter(
            Alert.asset_id == asset_id,
            Alert.sensor == anomaly["sensor"],
            Alert.status.in_(["open", "in_progress"])
        )
        .order_by(Alert.detected_at.desc(), Alert.id.desc())
        .first()
    )

    is_new = existing_alert is None

    if is_new:

        # Create a new alert
        alert = Alert(
            asset_id=asset_id,
            sensor=anomaly["sensor"],
            value=anomaly["value"],
            threshold=anomaly["threshold"],
            message=anomaly["message"],
            severity=anomaly["severity"],
            status="open",
            occurrence_count=1
        )

        db.add(alert)
        db.flush()

    else:

        # Update the existing alert
        alert = existing_alert

        alert.value = anomaly["value"]
        alert.last_seen_at = datetime.now(timezone.utc)
        alert.occurrence_count += 1

        # Keep the highest severity reached
        current_rank = SEVERITY_RANK[alert.severity]
        new_rank = SEVERITY_RANK[anomaly["severity"]]

        if new_rank > current_rank:
            alert.severity = anomaly["severity"]
            alert.threshold = anomaly["threshold"]
            alert.message = anomaly["message"]

    # Create a work order when necessary
    work_order = create_work_order_from_alert(db, alert)

    return alert, work_order, is_new