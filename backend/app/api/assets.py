
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.asset import Asset
from app.schemas.asset import AssetCreate, AssetResponse


router = APIRouter(
    prefix="/api/v1/assets",
    tags=["Assets"]
)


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


@router.get(
    "/",
    response_model=list[AssetResponse]
)
def get_assets(db: Session = Depends(get_db)):

    assets = db.query(Asset).all()

    return assets
