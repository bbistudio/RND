@echo off
title BBI Cost Studio R^&D Server
cd /d "%~dp0"
echo Starting BBI Cost Studio R^&D on http://127.0.0.1:8080 ...
start "" "http://127.0.0.1:8080"
python server.py --port 8080
pause
