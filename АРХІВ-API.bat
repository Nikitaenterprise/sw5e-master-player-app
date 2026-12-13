@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "%~dp0.node26\node.exe" set "PATH=%~dp0.node26;%PATH%"
node tools\check-node.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
echo.
echo   Зараз скачаю архів старого API sw5e.com у vendor\legacy-api.
echo   Це близько 15 МБ і кілька хвилин. Потрібна звичайна домашня мережа.
echo.
node tools\archive-legacy-api.mjs
pause
