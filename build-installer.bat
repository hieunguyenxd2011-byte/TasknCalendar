@echo off
chcp 65001 >nul
cd /d "%~dp0"
call npm install
call npm run dist
echo.
echo Xong. Xem thu muc dist\
pause
