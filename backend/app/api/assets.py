from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.asset import Asset
from app.models.sensor_measurement import SensorMeasurement
from app.schemas.asset import (
    AssetCreate,
    AssetListResponse,
    AssetResponse,
)

router = APIRouter(
    prefix="/api/v1/assets",
    tags=["Assets"]
)


# CREATE
@router.post(
    "/",
    response_model=AssetResponse,
    status_code=status.HTTP_201_CREATED
)
def create_asset(
    asset: AssetCreate,
    db: Session = Depends(get_db)
):
    new_asset = Asset(
        name=asset.name,
        asset_type=asset.asset_type,
        location=asset.location
    )

    db.add(new_asset)
    db.commit()
    db.refresh(new_asset)

    return new_asset


# READ ALL - Pagination, Filtering and Search
@router.get(
    "/",
    response_model=AssetListResponse
)
def get_assets(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    asset_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db)
):
    query = db.query(Asset)

    # Filter by asset type
    if asset_type:
        query = query.filter(
            Asset.asset_type.ilike(asset_type)
        )

    # Filter by status
    if status_filter:
        query = query.filter(
            Asset.status.ilike(status_filter)
        )

    # Search by name or location
    if search and search.strip():
        search_term = f"%{search.strip()}%"

        query = query.filter(
            or_(
                Asset.name.ilike(search_term),
                Asset.location.ilike(search_term)
            )
        )

    # Count total matching records before pagination
    total = query.count()

    # Calculate pagination
    offset = (page - 1) * page_size

    assets = (
        query
        .order_by(Asset.id.asc())
        .offset(offset)
        .limit(page_size)
        .all()
    )

    total_pages = (total + page_size - 1) // page_size

    return AssetListResponse(
        items=assets,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages
    )


# READ ONE
@router.get(
    "/{asset_id}",
    response_model=AssetResponse
)
def get_asset(
    asset_id: int,
    db: Session = Depends(get_db)
):
    asset = db.get(Asset, asset_id)

    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset not found"
        )

    return asset


# UPDATE
@router.put(
    "/{asset_id}",
    response_model=AssetResponse
)
def update_asset(
    asset_id: int,
    asset_data: AssetCreate,
    db: Session = Depends(get_db)
):
    asset = db.get(Asset, asset_id)

    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset not found"
        )

    asset.name = asset_data.name
    asset.asset_type = asset_data.asset_type
    asset.location = asset_data.location

    db.commit()
    db.refresh(asset)

    return asset


# DELETE
@router.delete(
    "/{asset_id}",
    status_code=status.HTTP_204_NO_CONTENT
)
def delete_asset(
    asset_id: int,
    db: Session = Depends(get_db)
):
    asset = db.get(Asset, asset_id)

    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset not found"
        )

    has_measurements = (
        db.query(SensorMeasurement.id)
        .filter(SensorMeasurement.asset_id == asset_id)
        .first()
    )

    if has_measurements:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete an asset with existing sensor measurements"
        )

    db.delete(asset)
    db.commit()

    return Response(status_code=status.HTTP_204_NO_CONTENT)