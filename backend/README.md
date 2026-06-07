# 3D 热传导方程求解器 - 后端

基于 FastAPI 的后端服务，提供符号解析、函数验证和求解历史记录管理功能。

## 技术栈

- **框架**: FastAPI 0.104 + Uvicorn
- **符号计算**: SymPy 1.12
- **数据库**: PostgreSQL 15 + SQLAlchemy 2.0 + asyncpg
- **数据验证**: Pydantic v2

## 功能特性

- 热源函数表达式验证与解析
- 抽象语法树 (AST) 生成
- LaTeX 公式输出
- 求解历史记录 CRUD
- 配置模板管理
- 函数验证日志记录

## 快速开始

### 前置要求

- Python 3.11+
- PostgreSQL 15+

### 1. 配置数据库

创建 PostgreSQL 数据库:

```sql
CREATE DATABASE heat_solver;
CREATE USER postgres WITH PASSWORD 'postgres';
GRANT ALL PRIVILEGES ON DATABASE heat_solver TO postgres;
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env` 并修改配置:

```bash
cp .env.example .env
```

### 3. 初始化数据库

执行数据库迁移:

```bash
psql -U postgres -d heat_solver -f migrations/001_initial_schema.sql
```

### 4. 安装依赖并启动

**Windows**:
```bash
start.bat
```

**Linux/Mac**:
```bash
chmod +x start.sh
./start.sh
```

或手动执行:

```bash
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 5. 验证服务

访问 API 文档: http://localhost:8000/docs

健康检查:
```bash
curl http://localhost:8000/health
```

## API 接口

### 函数验证

**POST** `/api/validate-function`

验证数学表达式的合法性。

请求体:
```json
{
  "expression": "sin(pi*x) * cos(pi*y)",
  "variables": ["x", "y", "z", "t"],
  "allowedFunctions": ["sin", "cos", "exp"]
}
```

响应:
```json
{
  "valid": true,
  "errors": [],
  "parsedExpression": "sin(pi*x)*cos(pi*y)",
  "variableUsages": {"x": true, "y": true, "z": false, "t": false},
  "simplifiedExpression": "sin(pi*x)*cos(pi*y)"
}
```

### 函数解析

**POST** `/api/parse-function`

解析表达式为 AST 和 LaTeX。

### 求解历史

- **GET** `/api/simulation-history` - 获取历史记录列表
- **GET** `/api/simulation-history/{id}` - 获取单条记录
- **POST** `/api/simulation-history` - 创建记录
- **PATCH** `/api/simulation-history/{id}` - 更新记录
- **DELETE** `/api/simulation-history/{id}` - 删除记录

### 配置模板

- **GET** `/api/config-templates` - 获取所有模板
- **GET** `/api/config-templates/default` - 获取默认模板
- **POST** `/api/config-templates` - 创建模板

### 可用函数

**GET** `/api/allowed-functions`

获取允许使用的数学函数列表。

## 项目结构

```
backend/
├── app/
│   ├── api/                 # API 路由控制器
│   │   ├── function_validator.py
│   │   ├── simulation_history.py
│   │   └── config_templates.py
│   ├── services/            # 业务逻辑层
│   │   └── symbolic_parser.py
│   ├── repositories/        # 数据访问层
│   │   └── repositories.py
│   ├── models/              # SQLAlchemy 模型
│   │   └── models.py
│   ├── schemas/             # Pydantic 模式
│   │   └── schemas.py
│   ├── config.py            # 配置管理
│   ├── database.py          # 数据库连接
│   └── main.py              # 应用入口
├── migrations/              # 数据库迁移
│   └── 001_initial_schema.sql
├── requirements.txt         # Python 依赖
├── .env.example            # 环境变量示例
├── start.bat               # Windows 启动脚本
└── start.sh                # Linux/Mac 启动脚本
```

## 支持的数学函数

- 三角函数: `sin`, `cos`, `tan`, `asin`, `acos`, `atan`
- 双曲函数: `sinh`, `cosh`, `tanh`
- 指数对数: `exp`, `log`, `sqrt`
- 其他: `abs`, `floor`, `ceil`, `sign`, `max`, `min`
- 常量: `pi`, `E`

## 支持的变量

- `x`, `y`, `z` - 空间坐标 (0-1 归一化)
- `t` - 时间
