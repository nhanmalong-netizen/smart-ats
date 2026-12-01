@echo off
chcp 65001 >nul
title Smart ATS - Backend Server
echo ==================================================
echo   DANG KHOI DONG BACKEND FASTAPI (PORT 8000)...
echo ==================================================
cd /d "%~dp0"
"%~dp0venv\Scripts\python.exe" run_server.py
pause
