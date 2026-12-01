@echo off
chcp 65001 >nul
title Smart ATS - Khoi Dong He Thong
echo ==================================================
echo   DANG KHOI DONG TRON BO HE THONG SMART ATS...
echo ==================================================

cd /d "%~dp0"

:: Kiem tra va khoi dong MySQL neu chua chay
netstat -ano | findstr ":3306 " >nul
if %errorlevel% neq 0 (
    echo [1/3] Dang khoi dong Co so du lieu MySQL Laragon...
    if exist "D:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysqld.exe" (
        start "MySQL Database" /min "D:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysqld.exe" --defaults-file="D:\laragon\bin\mysql\mysql-8.4.3-winx64\my.ini" --standalone
    ) else (
        echo [CANH BAO] Vui long mo Laragon va bam Start All de bat MySQL!
    )
    timeout /t 3 >nul
) else (
    echo [1/3] MySQL da san sang tren cong 3306.
)

:: Khoi dong Backend
echo [2/3] Dang khoi dong Backend FastAPI...
start "Smart ATS Backend" cmd /c "%~dp0start_backend.bat"

:: Khoi dong Frontend
echo [3/3] Dang khoi dong Frontend React...
start "Smart ATS Frontend" cmd /c "%~dp0start_frontend.bat"

echo.
echo He thong dang duoc khoi dong hoan tat:
echo  - Backend API: http://127.0.0.1:8000/docs
echo  - Frontend Web: http://localhost:5173
echo.
timeout /t 5 >nul
start http://localhost:5173
exit
