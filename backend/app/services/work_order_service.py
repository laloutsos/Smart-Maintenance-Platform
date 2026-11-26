from app.models.work_order import WorkOrder


def create_work_order_from_alert(db, alert):

    # Only critical alerts generate automatic work orders
    if alert.severity != "critical":
        return None

    # Check if a work order already exists for this alert
    existing_work_order = (
        db.query(WorkOrder)
        .filter(WorkOrder.alert_id == alert.id)
        .first()
    )

    if existing_work_order is not None:
        return existing_work_order

    # Create a new work order
    new_work_order = WorkOrder(
        asset_id=alert.asset_id,
        alert_id=alert.id,
        title=f"Investigate {alert.sensor} anomaly",
        description=alert.message,
        priority="critical"
    )

    db.add(new_work_order)

    return new_work_order