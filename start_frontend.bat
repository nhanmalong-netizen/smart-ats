@echo off
chcp 65001 >nul
title Smart ATS - Frontend React
echo ==================================================
echo   DANG KHOI DONG FRONTEND REACT VITE (PORT 5173)...
echo ==================================================
cd /d "%~dp0frontend"
npm run dev
pause
