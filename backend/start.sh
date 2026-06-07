#!/bin/bash
echo "========================================"
echo "  3D Heat Conduction Solver - Backend"
echo "========================================"
echo ""

echo "[1/3] Creating virtual environment..."
python3 -m venv venv
source venv/bin/activate

echo ""
echo "[2/3] Installing dependencies..."
pip install -r requirements.txt

echo ""
echo "[3/3] Starting FastAPI server..."
echo ""
echo "Server will run on: http://localhost:8000"
echo "API Documentation: http://localhost:8000/docs"
echo ""

python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
