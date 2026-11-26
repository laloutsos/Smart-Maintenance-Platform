
from pydantic import BaseModel, ConfigDict


class AssetCreate(BaseModel):
    name: str
    asset_type: str
    location: str


class AssetResponse(BaseModel):
    id: int
    name: str
    asset_type: str
    location: str
    status: str

    model_config = ConfigDict(from_attributes=True)


class AssetListResponse(BaseModel):
    items: list[AssetResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
