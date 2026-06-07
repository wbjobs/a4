from typing import Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..schemas import schemas
from ..repositories.repositories import HistoryRepository

router = APIRouter()


def _record_to_schema(record) -> schemas.SimulationRecord:
    config_data = record.config if isinstance(record.config, dict) else {}
    grid_size = config_data.get("gridSize", {"x": record.grid_size_x, "y": record.grid_size_y, "z": record.grid_size_z})

    config = schemas.SimulationConfig(
        id=record.id,
        name=record.name,
        gridSize=schemas.GridSize(**grid_size) if isinstance(grid_size, dict) else grid_size,
        timeStep=config_data.get("timeStep", record.time_step),
        thermalConductivity=config_data.get("thermalConductivity", record.thermal_conductivity),
        density=config_data.get("density", 1.0),
        specificHeat=config_data.get("specificHeat", 1.0),
        initialTemperature=config_data.get("initialTemperature", 25.0),
        boundaryCondition=config_data.get("boundaryCondition", "dirichlet"),
        sourceFunction=record.source_function,
        sourceAmplitude=config_data.get("sourceAmplitude", 100.0),
        createdAt=record.created_at,
    )

    return schemas.SimulationRecord(
        id=record.id,
        config=config,
        startTime=record.start_time,
        endTime=record.end_time,
        totalSteps=record.total_steps,
        finalTemperatureRange=schemas.TemperatureRange(
            min=record.temp_min if record.temp_min is not None else 0,
            max=record.temp_max if record.temp_max is not None else 0,
            avg=record.temp_avg if record.temp_avg is not None else 0,
        ),
        status=record.status,
        createdAt=record.created_at,
        updatedAt=record.updated_at,
    )


@router.get("/simulation-history", response_model=dict)
async def get_simulation_history(
    page: int = Query(1, ge=1),
    pageSize: int = Query(10, ge=1, le=100),
    startDate: Optional[str] = None,
    endDate: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    from datetime import datetime

    start_dt = None
    end_dt = None

    if startDate:
        start_dt = datetime.fromisoformat(startDate.replace("Z", "+00:00"))
    if endDate:
        end_dt = datetime.fromisoformat(endDate.replace("Z", "+00:00"))

    repo = HistoryRepository(db)
    items, total = await repo.list(
        page=page,
        page_size=pageSize,
        start_date=start_dt,
        end_date=end_dt,
        status=status,
        search=search,
    )

    return {
        "items": [_record_to_schema(item) for item in items],
        "total": total,
        "page": page,
        "pageSize": pageSize,
    }


@router.get("/simulation-history/{record_id}", response_model=schemas.SimulationRecord)
async def get_simulation_record(
    record_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    repo = HistoryRepository(db)
    record = await repo.get_by_id(record_id)

    if not record:
        raise HTTPException(status_code=404, detail="Record not found")

    return _record_to_schema(record)


@router.post("/simulation-history", response_model=schemas.SimulationRecord, status_code=201)
async def create_simulation_record(
    data: schemas.SimulationRecordCreate,
    db: AsyncSession = Depends(get_db),
):
    repo = HistoryRepository(db)
    record = await repo.create(data)
    return _record_to_schema(record)


@router.patch("/simulation-history/{record_id}", response_model=schemas.SimulationRecord)
async def update_simulation_record(
    record_id: UUID,
    data: schemas.SimulationRecordUpdate,
    db: AsyncSession = Depends(get_db),
):
    repo = HistoryRepository(db)
    record = await repo.update(record_id, data)

    if not record:
        raise HTTPException(status_code=404, detail="Record not found")

    return _record_to_schema(record)


@router.delete("/simulation-history/{record_id}", status_code=204)
async def delete_simulation_record(
    record_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    repo = HistoryRepository(db)
    success = await repo.delete(record_id)

    if not success:
        raise HTTPException(status_code=404, detail="Record not found")

    return None
