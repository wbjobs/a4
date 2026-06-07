from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    APP_NAME: str = "3D Heat Conduction Solver API"
    VERSION: str = "1.0.0"
    DEBUG: bool = True

    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/heat_solver"
    SYNC_DATABASE_URL: str = "postgresql+psycopg2://postgres:postgres@localhost:5432/heat_solver"

    ALLOWED_FUNCTIONS: list[str] = [
        "sin", "cos", "tan", "exp", "log", "sqrt", "abs",
        "sinh", "cosh", "tanh", "asin", "acos", "atan",
        "pi", "E", "floor", "ceil", "sign", "max", "min"
    ]

    ALLOWED_VARIABLES: list[str] = ["x", "y", "z", "t"]

    MAX_EXPRESSION_LENGTH: int = 1000

    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:3000",
    ]


settings = Settings()
