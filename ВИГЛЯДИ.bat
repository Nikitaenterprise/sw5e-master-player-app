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
echo   Відкриється огляд виглядів: той самий лист у шістдесяти варіантах.
echo   Галочка - подобається, поруч коментар. Усе це живе в браузері,
echo   у журнал сесії не потрапляє. Кнопка "Забрати підсумок" зберігає файл.
echo   З телефона: відскануй QR нижче - він веде просто на огляд.
echo.
set HOLOTABLE_DEMO=1
set HOLOTABLE_OPEN=/looks.html
set HOLOTABLE_PHONE=/looks.html
call npm start
pause
