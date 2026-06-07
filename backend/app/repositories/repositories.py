from typing import Optional, List, Tuple, Any
from datetime import datetime, timezone
from uuid import UUID
from sqlalchemy import select, func, and_, or_
from sqlalchemy.ext.asyncio import AsyncSession

from ..models.models import SimulationHistory, ConfigTemplate, FunctionValidationLog
from ..schemas import schemas


class HistoryRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(self, data: schemas.SimulationRecordCreate) -> SimulationHistory:
        config_dict = data.config.model_dump()

        record = SimulationHistory(
            name=data.config.name,
            config=config_dict,
            grid_size_x=data.config.gridSize.x,
            grid_size_y=data.config.gridSize.y,
            grid_size_z=data.config.gridSize.z,
            time_step=data.config.timeStep,
            thermal_conductivity=data.config.thermalConductivity,
            source_function=data.config.sourceFunction,
            start_time=data.startTime or datetime.now(timezone.utc),
            total_steps=0,
            status=data.status,
        )

        self.db.add(record)
        await self.db.commit()
        await self.db.refresh(record)
        return record

    async def get_by_id(self, record_id: UUID) -> Optional[SimulationHistory]:
        result = await self.db.execute(
            select(SimulationHistory).where(SimulationHistory.id == record_id)
        )
        return result.scalar_one_or_none()

    async def list(
        self,
        page: int = 1,
        page_size: int = 10,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
        status: Optional[str] = None,
        search: Optional[str] = None,
    ) -> Tuple[List[SimulationHistory], int]:
        query = select(SimulationHistory)

        conditions = []
        if start_date:
            conditions.append(SimulationHistory.created_at >= start_date)
        if end_date:
            conditions.append(SimulationHistory.created_at <= end_date)
        if status:
            conditions.append(SimulationHistory.status == status)
        if search:
            conditions.append(
                or_(
                    SimulationHistory.name.ilike(f"%{search}%"),
                    SimulationHistory.source_function.ilike(f"%{search}%"),
                )
            )

        if conditions:
            query = query.where(and_(*conditions))

        count_query = select(func.count()).select_from(query.subquery())
        total_result = await self.db.execute(count_query)
        total = total_result.scalar() or 0

        query = query.order_by(SimulationHistory.created_at.desc())
        query = query.offset((page - 1) * page_size).limit(page_size)

        result = await self.db.execute(query)
        items = list(result.scalars().all())

        return items, total

    async def update(
        self,
        record_id: UUID,
        data: schemas.SimulationRecordUpdate
    ) -> Optional[SimulationHistory]:
        record = await self.get_by_id(record_id)
        if not record:
            return None

        update_data = data.model_dump(exclude_unset=True)

        if "finalTemperatureRange" in update_data:
            temp_range = update_data.pop("finalTemperatureRange")
            if temp_range:
                record.temp_min = temp_range.get("min")
                record.temp_max = temp_range.get("max")
                record.temp_avg = temp_range.get("avg")

        for key, value in update_data.items():
            snake_key = ''.join(['_' + c.lower() if c.isupper() else c for c in key]).lstrip('_')
            if hasattr(record, snake_key) and value is not None:
                setattr(record, snake_key, value)

        record.updated_at = datetime.now(timezone.utc)

        await self.db.commit()
        await self.db.refresh(record)
        return record

    async def delete(self, record_id: UUID) -> bool:
        record = await self.get_by_id(record_id)
        if not record:
            return False

        await self.db.delete(record)
        await self.db.commit()
        return True


class ConfigRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_all(self) -> List[ConfigTemplate]:
        result = await self.db.execute(
            select(ConfigTemplate).order_by(ConfigTemplate.sort_order, ConfigTemplate.created_at)
        )
        return list(result.scalars().all())

    async def get_default(self) -> Optional[ConfigTemplate]:
        result = await self.db.execute(
            select(ConfigTemplate).where(ConfigTemplate.is_default == True).limit(1)
        )
        return result.scalar_one_or_none()

    async def get_by_id(self, config_id: UUID) -> Optional[ConfigTemplate]:
        result = await self.db.execute(
            select(ConfigTemplate).where(ConfigTemplate.id == config_id)
        )
        return result.scalar_one_or_none()

    async def create(self, data: schemas.ConfigTemplateBase) -> ConfigTemplate:
        config = ConfigTemplate(
            name=data.name,
            description=data.description,
            config_data=data.configData,
            is_default=data.isDefault,
            sort_order=data.sortOrder,
        )
        self.db.add(config)
        await self.db.commit()
        await self.db.refresh(config)
        return config


class ValidationLogRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def log_validation(
        self,
        expression: str,
        is_valid: bool,
        errors: List[str],
        metadata: Optional[Dict[str, Any]] = None
    ) -> FunctionValidationLog:
        log = FunctionValidationLog(
            expression=expression,
            is_valid=is_valid,
            errors=errors,
            metadata=metadata,
        )
        self.db.add(log)
        await self.db.commit()
        await self.db.refresh(log)
        return log
