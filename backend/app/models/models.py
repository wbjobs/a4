import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Float, DateTime, Boolean, Text, JSON, Index
from sqlalchemy.dialects.postgresql import UUID

from ..database import Base


def utc_now():
    return datetime.now(timezone.utc)


class SimulationHistory(Base):
    __tablename__ = "simulation_history"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(255), nullable=False)
    config = Column(JSON, nullable=False)
    grid_size_x = Column(Integer, nullable=False, default=32)
    grid_size_y = Column(Integer, nullable=False, default=32)
    grid_size_z = Column(Integer, nullable=False, default=32)
    time_step = Column(Float, nullable=False, default=0.001)
    thermal_conductivity = Column(Float, nullable=False, default=1.0)
    source_function = Column(Text, nullable=False)
    start_time = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    end_time = Column(DateTime(timezone=True))
    total_steps = Column(Integer, nullable=False, default=0)
    temp_min = Column(Float)
    temp_max = Column(Float)
    temp_avg = Column(Float)
    status = Column(String(50), nullable=False, default="running")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    __table_args__ = (
        Index("idx_sim_history_status", "status"),
        Index("idx_sim_history_created_at", "created_at"),
        Index("idx_sim_history_source_func", "source_function"),
    )


class ConfigTemplate(Base):
    __tablename__ = "config_template"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(255), nullable=False, unique=True)
    description = Column(Text)
    config_data = Column(JSON, nullable=False)
    is_default = Column(Boolean, nullable=False, default=False)
    sort_order = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    __table_args__ = (
        Index("idx_config_template_default", "is_default"),
        Index("idx_config_template_sort", "sort_order"),
    )


class FunctionValidationLog(Base):
    __tablename__ = "function_validation_log"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    expression = Column(Text, nullable=False)
    is_valid = Column(Boolean, nullable=False)
    errors = Column(JSON)
    metadata = Column(JSON)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    __table_args__ = (
        Index("idx_func_log_valid", "is_valid"),
        Index("idx_func_log_created", "created_at"),
    )
