from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .api import function_validator, simulation_history, config_templates
from .database import engine, Base

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    debug=settings.DEBUG,
    description="3D Heat Conduction Equation Solver API with Symbolic Computing",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


@app.get("/")
async def root():
    return {
        "name": settings.APP_NAME,
        "version": settings.VERSION,
        "status": "running",
        "endpoints": {
            "validate_function": "/api/validate-function",
            "parse_function": "/api/parse-function",
            "simulation_history": "/api/simulation-history",
            "config_templates": "/api/config-templates",
        },
    }


@app.get("/health")
async def health_check():
    return {"status": "healthy"}


app.include_router(function_validator.router, prefix="/api", tags=["Functions"])
app.include_router(simulation_history.router, prefix="/api", tags=["History"])
app.include_router(config_templates.router, prefix="/api", tags=["Configs"])
