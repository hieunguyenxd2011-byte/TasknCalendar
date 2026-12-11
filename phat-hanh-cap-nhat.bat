@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === PHAT HANH BAN CAP NHAT ===
if not exist node_modules call npm install || goto :loi
node publish-update.js check || goto :loi
call npm test || goto :loi
echo Tang so phien ban (patch)...
call npm run bump || goto :loi
echo Dong goi va ky so vao thu muc updates\ ...
call npm run publish-update || goto :loi
echo.
echo Xong. Cac may da cai app se tu cap nhat (kiem tra luc mo app va moi 30 phut).
pause
exit /b 0

:loi
echo.
echo DA DUNG: xem thong bao loi phia tren.
pause
exit /b 1
