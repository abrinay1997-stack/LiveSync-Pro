@echo off
echo ==========================================
echo   Sincronizando cambios con GitHub...
echo ==========================================

REM Verifica en quÃ© rama estamos
git branch --show-current

REM Pide el mensaje del commit
set /p commit_msg="supabase actualizacion (Enter para "Actualizacion rapida"): "
if "%commit_msg%"=="" set commit_msg="Actualizacion rapida"

echo.
echo Agregando archivos...
git add .

echo.
echo Creando commit...
git commit -m "%commit_msg%"

echo.
echo Subiendo cambios...
git push

echo.
echo ==========================================
echo   ¡Listo! Cambios subidos exitosamente.
echo ==========================================
pause

