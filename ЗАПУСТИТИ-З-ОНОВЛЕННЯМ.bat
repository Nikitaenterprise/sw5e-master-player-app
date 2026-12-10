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
if not exist "node_modules\@holotable\protocol" (
  echo.
  echo   Внутрішні пакети не підключені, і сервер не стартує.
  echo   Лікується одним: запусти ВСТАНОВИТИ.bat, тоді спробуй ще раз.
  echo.
  pause
  exit /b 1
)
echo.
echo   Режим «розробка за столом»: зміни коду підхоплюються самі, гра не зупиняється.
echo   Зламана збірка сесію не валить — у майстра зʼявиться червоний рядок, гра йде далі.
echo   Звичайна гра — ЗАПУСТИТИ.bat.
echo.
set HOLOTABLE_DEMO=
set HOLOTABLE_OPEN=/?as=gm
call npm run hot
pause
