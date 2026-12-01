from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.asset import Asset
from app.models.alert import Alert
from app.models.work_order import WorkOrder
from datetime import datetime, timezone

from app.schemas.work_order import (
    WorkOrderCreate,
    WorkOrderResponse,
    WorkOrderListResponse,
    WorkOrderUpdate
)


router = APIRouter(
    prefix="/api/v1/work-orders",
    tags=["Work Orders"]
)


# CREATE WORK ORDER
@router.post("/", response_model=WorkOrderResponse, status_code=201)
def create_work_order(
    work_order_data: WorkOrderCreate,
    db: Session = Depends(get_db)
):
    # Check if asset exists
    asset = db.get(Asset, work_order_data.asset_id)

    if asset is None:
        raise HTTPException(
            status_code=404,
            detail="Asset not found"
        )

    # Check if alert exists and belongs to the selected asset
    if work_order_data.alert_id is not None:
        alert = db.get(Alert, work_order_data.alert_id)

        if alert is None:
            raise HTTPException(
                status_code=404,
                detail="Alert not found"
            )

        if alert.asset_id != work_order_data.asset_id:
            raise HTTPException(
                status_code=400,
                detail="Alert does not belong to this asset"
            )

        # Check if a work order already exists for this alert
        existing_work_order = (
            db.query(WorkOrder)
            .filter(
                WorkOrder.alert_id == work_order_data.alert_id
            )
            .first()
        )

        if existing_work_order is not None:
            raise HTTPException(
                status_code=409,
                detail="A work order already exists for this alert"
            )

    new_work_order = WorkOrder(
        asset_id=work_order_data.asset_id,
        alert_id=work_order_data.alert_id,
        title=work_order_data.title,
        description=work_order_data.description,
        priority=work_order_data.priority
    )

    db.add(new_work_order)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if getattr(getattr(error.orig, "diag", None), "constraint_name", None) == "uq_work_orders_alert_id":
            raise HTTPException(
                status_code=409,
                detail="A work order already exists for this alert",
            ) from error
        raise
    db.refresh(new_work_order)

    return new_work_order


# GET ALL WORK ORDERS
@router.get("/", response_model=WorkOrderListResponse)
def get_work_orders(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    asset_id: int | None = Query(None, ge=1),
    priority: str | None = None,
    work_order_status: str | None = Query(None, alias="status"),
    alert_id: list[int] | None = Query(None),
    db: Session = Depends(get_db)
):
    query = db.query(WorkOrder)

    # Filter by asset
    if asset_id is not None:
        query = query.filter(WorkOrder.asset_id == asset_id)

    if alert_id is not None:
        query = query.filter(WorkOrder.alert_id.in_(alert_id))

    # Filter by priority
    if priority is not None:
        query = query.filter(WorkOrder.priority == priority)

    # Filter by status
    if work_order_status is not None:
        query = query.filter(WorkOrder.status == work_order_status)

    total = query.count()

    work_orders = (
        query
        .order_by(WorkOrder.created_at.desc(), WorkOrder.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    total_pages = (total + page_size - 1) // page_size

    return WorkOrderListResponse(
        items=work_orders,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages
    )


# GET ONE WORK ORDER
@router.get("/{work_order_id}", response_model=WorkOrderResponse)
def get_work_order(
    work_order_id: int,
    db: Session = Depends(get_db)
):
    work_order = db.get(WorkOrder, work_order_id)

    if work_order is None:
        raise HTTPException(
            status_code=404,
            detail="Work order not found"
        )

    return work_order

# UPDATE WORK ORDER STATUS
@router.patch("/{work_order_id}", response_model=WorkOrderResponse)
def update_work_order(
    work_order_id: int,
    work_order_data: WorkOrderUpdate,
    db: Session = Depends(get_db)
):
    work_order = db.get(WorkOrder, work_order_id)

    if work_order is None:
        raise HTTPException(
            status_code=404,
            detail="Work order not found"
        )

    for field in ("diagnosis", "intervention"):
        if field in work_order_data.model_fields_set:
            setattr(work_order, field, getattr(work_order_data, field))

    new_status = work_order_data.status

    # Update status
    work_order.status = new_status

    # Record completion time
    if new_status == "completed":
        if work_order.completed_at is None:
            work_order.completed_at = datetime.now(timezone.utc)

    else:
        work_order.completed_at = None

    db.commit()
    db.refresh(work_order)

    return work_order