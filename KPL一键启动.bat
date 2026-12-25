@echo off
title KPL Proxy Server

echo.
echo ================================================
echo   KPL Board Monitor - Quick Start
echo ================================================
echo.

cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js not found!
    echo.
    echo Please install Node.js: https://nodejs.org/
    echo Download LTS version, check "Add to PATH" when installing.
    echo.
    pause
    exit /b 1
)

echo [OK] Node.js:
node --version
echo.

if not exist "server.js" (
    echo [ERROR] server.js not found!
    echo Make sure server.js is in the same folder as this bat file.
    echo.
    pause
    exit /b 1
)

echo [START] Proxy server on port 9527...
echo.

start /b node server.js

echo [WAIT] Starting server...
timeout /t 3 /nobreak >nul

echo [OK] Proxy server started!
echo.

echo [OPEN] Opening browser: http://localhost:9527
