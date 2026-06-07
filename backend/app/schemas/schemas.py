from datetime import datetime
from typing import Optional, Dict, Any, List
from uuid import UUID
from pydantic import BaseModel, Field, field_validator


class GridSize(BaseModel):
    x: int = Field(..., ge=4, le=128, description="Grid size in X dimension")
    y: int = Field(..., ge=4, le=128, description="Grid size in Y dimension")
    z: int = Field(..., ge=4, le=128, description="Grid size in Z dimension")


class SimulationConfig(BaseModel):
    id: Optional[UUID] = None
    name: str = Field(..., min_length=1, max_length=255)
    gridSize: GridSize
    timeStep: float = Field(..., gt=0, le=1.0, description="Time step for simulation")
    thermalConductivity: float = Field(..., gt=0, le=1000.0, description="Thermal conductivity coefficient")
    density: float = Field(..., gt=0, le=10000.0, description="Material density")
    specificHeat: float = Field(..., gt=0, le=10000.0, description="Specific heat capacity")
    initialTemperature: float = Field(..., ge=-273.15, le=10000.0, description="Initial temperature")
    boundaryCondition: str = Field(..., pattern="^(dirichlet|neumann|periodic)$")
    sourceFunction: str = Field(..., min_length=1, max_length=1000)
    sourceAmplitude: float = Field(..., ge=-10000.0, le=10000.0, description="Heat source amplitude")
    createdAt: Optional[datetime] = None

    class Config:
        from_attributes = True


class TemperatureRange(BaseModel):
    min: float
    max: float
    avg: float


class SimulationRecordBase(BaseModel):
    config: SimulationConfig
    startTime: datetime
    endTime: Optional[datetime] = None
    totalSteps: int = Field(..., ge=0)
    finalTemperatureRange: TemperatureRange
    status: str = Field(..., pattern="^(running|completed|paused|error)$")


class SimulationRecord(SimulationRecordBase):
    id: UUID
    createdAt: datetime
    updatedAt: datetime

    class Config:
        from_attributes = True


class SimulationRecordCreate(BaseModel):
    config: SimulationConfig
    startTime: Optional[datetime] = None
    status: str = Field(default="running", pattern="^(running|completed|paused|error)$")


class SimulationRecordUpdate(BaseModel):
    endTime: Optional[datetime] = None
    totalSteps: Optional[int] = None
    finalTemperatureRange: Optional[TemperatureRange] = None
    status: Optional[str] = Field(None, pattern="^(running|completed|paused|error)$")


class FunctionValidateRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=1000)
    variables: List[str] = Field(default_factory=lambda: ["x", "y", "z", "t"])
    allowedFunctions: List[str]

    @field_validator("expression")
    @classmethod
    def expression_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Expression cannot be empty")
        return v.strip()


class FunctionValidateResponse(BaseModel):
    valid: bool
    errors: List[str] = Field(default_factory=list)
    parsedExpression: Optional[str] = None
    variableUsages: Optional[Dict[str, bool]] = None
    simplifiedExpression: Optional[str] = None


class FunctionParseRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=1000)
    variables: List[str] = Field(default_factory=lambda: ["x", "y", "z", "t"])


class FunctionParseResponse(BaseModel):
    expression: str
    variables: List[str]
    ast: Dict[str, Any]
    latex: Optional[str] = None
    is_valid: bool
    errors: List[str] = Field(default_factory=list)


class HistoryQueryParams(BaseModel):
    page: int = Field(default=1, ge=1)
    pageSize: int = Field(default=10, ge=1, le=100)
    startDate: Optional[datetime] = None
    endDate: Optional[datetime] = None
    status: Optional[str] = None
    search: Optional[str] = None


class PaginatedResponse(BaseModel):
    pass


class ConfigTemplateBase(BaseModel):
    name: str
    description: Optional[str] = None
    configData: Dict[str, Any]
    isDefault: bool = False
    sortOrder: int = 0


class ConfigTemplateResponse(ConfigTemplateBase):
    id: UUID
    createdAt: datetime

    class Config:
        from_attributes = True
