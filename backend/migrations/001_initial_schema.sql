-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Create update timestamp function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 求解历史记录表
CREATE TABLE IF NOT EXISTS simulation_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    config JSONB NOT NULL,
    grid_size_x INTEGER NOT NULL DEFAULT 32,
    grid_size_y INTEGER NOT NULL DEFAULT 32,
    grid_size_z INTEGER NOT NULL DEFAULT 32,
    time_step DOUBLE PRECISION NOT NULL DEFAULT 0.001,
    thermal_conductivity DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    source_function TEXT NOT NULL,
    start_time TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    end_time TIMESTAMP WITH TIME ZONE,
    total_steps INTEGER NOT NULL DEFAULT 0,
    temp_min DOUBLE PRECISION,
    temp_max DOUBLE PRECISION,
    temp_avg DOUBLE PRECISION,
    status VARCHAR(50) NOT NULL DEFAULT 'running',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sim_history_status ON simulation_history(status);
CREATE INDEX IF NOT EXISTS idx_sim_history_created_at ON simulation_history(created_at);
CREATE INDEX IF NOT EXISTS idx_sim_history_source_func ON simulation_history(source_function);

DROP TRIGGER IF EXISTS update_simulation_history_modtime ON simulation_history;
CREATE TRIGGER update_simulation_history_modtime
    BEFORE UPDATE ON simulation_history
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 配置模板表
CREATE TABLE IF NOT EXISTS config_template (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL UNIQUE,
    description TEXT,
    config_data JSONB NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_config_template_default ON config_template(is_default);
CREATE INDEX IF NOT EXISTS idx_config_template_sort ON config_template(sort_order);

-- 函数验证日志表
CREATE TABLE IF NOT EXISTS function_validation_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expression TEXT NOT NULL,
    is_valid BOOLEAN NOT NULL,
    errors JSONB,
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_func_log_valid ON function_validation_log(is_valid);
CREATE INDEX IF NOT EXISTS idx_func_log_created ON function_validation_log(created_at);

-- Insert default config templates
INSERT INTO config_template (name, description, config_data, is_default, sort_order)
VALUES 
(
    '基础正弦热源',
    '简单的XY平面正弦热源分布',
    '{
        "gridSize": {"x": 32, "y": 32, "z": 32},
        "timeStep": 0.001,
        "thermalConductivity": 1.0,
        "density": 1.0,
        "specificHeat": 1.0,
        "initialTemperature": 25.0,
        "boundaryCondition": "dirichlet",
        "sourceFunction": "sin(pi*x) * cos(pi*y)",
        "sourceAmplitude": 100.0
    }'::jsonb,
    true,
    1
),
(
    '高斯热源',
    '中心高斯热源，随时间衰减',
    '{
        "gridSize": {"x": 32, "y": 32, "z": 32},
        "timeStep": 0.0005,
        "thermalConductivity": 0.8,
        "density": 1.0,
        "specificHeat": 1.0,
        "initialTemperature": 20.0,
        "boundaryCondition": "neumann",
        "sourceFunction": "exp(-((x-0.5)^2 + (y-0.5)^2 + (z-0.5)^2) / 0.05) * exp(-t)",
        "sourceAmplitude": 200.0
    }'::jsonb,
    false,
    2
)
ON CONFLICT (name) DO NOTHING;
