# 3D 热传导方程求解器 (Heat Conduction Solver)

一个基于 Web 的 3D 热传导方程温度场分布可视化平台，结合前端 WebGL 实时渲染与后端符号计算能力。

## 功能特性

- 🌡️ **3D 温度场可视化** - 使用 Three.js 实时渲染三维温度分布
- ⚡ **GPU 加速求解** - 基于 GPU.js 的显式欧拉有限差分法
- 📝 **自定义热源函数** - 支持 `sin(x)*cos(y)` 等数学表达式
- 🔍 **符号计算验证** - 后端 SymPy 验证函数合法性
- 💾 **求解历史记录** - PostgreSQL 存储求解配置和结果
- 🎨 **多种可视化模式** - 切片视图、等值面、颜色映射
- 📊 **实时性能监控** - FPS、GFLOPS、温度统计

## 技术架构

```
┌─────────────────────────────────────────────────────────┐
│                     前端 (浏览器)                        │
├─────────────────┬─────────────────┬─────────────────────┤
│  React 18 UI    │  Three.js 3D    │  GPU.js 求解器       │
│  Zustand 状态   │  R3F + Drei    │  有限差分法 (FDM)    │
└─────────────────┴─────────────────┴─────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────┐
│                     后端 (FastAPI)                       │
├─────────────────────────────────────────────────────────┤
│  函数验证  │  符号解析  │  历史记录  │  配置模板         │
│  SymPy    │  SymPy     │  SQLAlchemy │                   │
└─────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────┐
│                   PostgreSQL 数据库                      │
└─────────────────────────────────────────────────────────┘
```

## 数学原理

求解三维热传导方程:

```
∂T/∂t = α ∇²T + Q(x,y,z,t)
```

其中:
- `T(x,y,z,t)` - 温度场
- `α = k/(ρc)` - 热扩散系数
- `Q` - 热源函数
- 使用显式欧拉法进行时间离散
- 使用中心差分法进行空间离散

## 快速开始

### 前置要求

- Node.js 18+
- Python 3.11+
- PostgreSQL 15+

### 1. 启动后端服务

```bash
cd backend

# Windows
start.bat

# Linux/Mac
./start.sh
```

详细说明请查看 [backend/README.md](backend/README.md)

### 2. 启动前端服务

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev
```

### 3. 访问应用

前端: http://localhost:5173

后端 API: http://localhost:8000

API 文档: http://localhost:8000/docs

## 使用说明

1. **配置参数** - 在左侧面板设置热传导系数、网格分辨率等参数
2. **输入热源函数** - 输入自定义数学表达式（如 `sin(pi*x) * cos(pi*y)`）
3. **开始求解** - 点击"开始求解"按钮启动 GPU 计算
4. **查看结果** - 3D 视图实时显示温度场演化
5. **调整可视化** - 在右侧面板切换颜色映射、切片视图等

## 项目结构

```
.
├── backend/                    # FastAPI 后端
│   ├── app/
│   │   ├── api/                # API 路由
│   │   ├── services/           # 业务逻辑
│   │   ├── repositories/       # 数据访问
│   │   ├── models/             # 数据模型
│   │   └── schemas/            # 请求/响应模式
│   └── migrations/             # 数据库迁移
├── frontend/                   # (此目录) React 前端
│   ├── src/
│   │   ├── components/         # React 组件
│   │   ├── pages/              # 页面组件
│   │   ├── store/              # Zustand 状态管理
│   │   ├── services/           # API 服务
│   │   └── utils/              # 工具函数 (求解器)
│   └── ...
├── shared/                     # 共享类型定义
│   └── types.ts
└── .trae/documents/            # 项目文档
    ├── PRD_3D热传导可视化.md
    └── 技术架构_3D热传导可视化.md
```

## 前端依赖

- `react` 18 - UI 框架
- `three` + `@react-three/fiber` - 3D 渲染
- `@react-three/drei` - Three.js 工具库
- `@react-three/postprocessing` - 后期处理
- `gpu.js` - GPU 加速计算
- `zustand` - 状态管理
- `lucide-react` - 图标库
- `tailwindcss` 3 - 样式框架

## 后端依赖

- `fastapi` - Web 框架
- `sympy` - 符号计算
- `sqlalchemy` + `asyncpg` - 数据库 ORM
- `pydantic` - 数据验证

## 性能指标

默认配置 (32×32×32 网格):
- 单步计算: ~1-2ms (GPU)
- 约 50-60 FPS
- 约 10-50 GFLOPS

## 开发命令

**前端**:
```bash
npm run dev      # 开发服务器
npm run build    # 生产构建
npm run lint     # 代码检查
npm run check    # 类型检查
```

**后端**:
```bash
cd backend
python -m uvicorn app.main:app --reload
```

## 文档

- [产品需求文档 (PRD)](.trae/documents/PRD_3D热传导可视化.md)
- [技术架构文档](.trae/documents/技术架构_3D热传导可视化.md)
- [后端开发文档](backend/README.md)

## License

MIT
