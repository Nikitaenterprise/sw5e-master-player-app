@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "%~dp0.node26\node.exe" set "PATH=%~dp0.node26;%PATH%"
node tools\check-node.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo.
  echo   Спершу запусти ВСТАНОВИТИ.bat
  echo.
  pause
  exit /b 1
)
echo.
echo   Друкую всі аркуші в PDF: листи персонажів, корабель, станції.
echo   Нічого не змінюється - сервер працює в режимі демо.
echo.
call npm run build
if errorlevel 1 (
  echo.
  echo   Збірка впала - друкувати нічого. Подивись помилку вище.
  echo.
  pause
  exit /b 1
)
node --import tsx tools\print-snapshots.ts %1
if errorlevel 1 (
  pause
  exit /b 1
)
start "" "%~dp0.cache\друк-перегляд"
pause
