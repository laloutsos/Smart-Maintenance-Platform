from app.models.work_order import WorkOrder


PRIORITY_BY_SEVERITY = {
    "high": "high",
    "critical": "critical"
}

PRIORITY_RANK = {
    "low": 1,
    "medium": 2,
    "high": 3,
    "critical": 4
}


def create_work_order_from_alert(db, alert):

    priority = PRIORITY_BY_SEVERITY.get(alert.severity)

    if priority is None:
        return None

    existing_work_order = (
        db.query(WorkOrder)
        .filter(WorkOrder.alert_id == alert.id)
        .first()
    )

    if existing_work_order is not None:

        # Escalate priority if necessary
        if existing_work_order.status in ["open", "in_progress"]:

            current_rank = PRIORITY_RANK[existing_work_order.priority]
            new_rank = PRIORITY_RANK[priority]

            if new_rank > current_rank:
                existing_work_order.priority = priority

        return None

    new_work_order = WorkOrder(
        asset_id=alert.asset_id,
        alert_id=alert.id,
        title=f"Investigate {alert.sensor} anomaly",
        description=alert.message,
        priority=priority
    )

    db.add(new_work_order)

    return new_work_order