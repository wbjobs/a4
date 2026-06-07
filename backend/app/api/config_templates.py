from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..schemas import schemas
from ..repositories.repositories import ConfigRepository

router = APIRouter()


def _config_to_schema(config) -> schemas.ConfigTemplateResponse:
    return schemas.ConfigTemplateResponse(
        id=config.id,
        name=config.name,
        description=config.description,
        configData=config.config_data,
        isDefault=config.is_default,
        sortOrder=config.sort_order,
        createdAt=config.created_at,
    )


@router.get("/config-templates", response_model=List[schemas.ConfigTemplateResponse])
async def get_config_templates(db: AsyncSession = Depends(get_db)):
    repo = ConfigRepository(db)
    templates = await repo.get_all()
    return [_config_to_schema(t) for t in templates]


@router.get("/config-templates/default", response_model=schemas.ConfigTemplateResponse)
async def get_default_config(db: AsyncSession = Depends(get_db)):
    repo = ConfigRepository(db)
    template = await repo.get_default()

    if not template:
        templates = await repo.get_all()
        if templates:
            template = templates[0]
        else:
            raise HTTPException(status_code=404, detail="No config templates found")

    return _config_to_schema(template)


@router.post("/config-templates", response_model=schemas.ConfigTemplateResponse, status_code=201)
async def create_config_template(
    data: schemas.ConfigTemplateBase,
    db: AsyncSession = Depends(get_db),
):
    repo = ConfigRepository(db)
    template = await repo.create(data)
    return _config_to_schema(template)
