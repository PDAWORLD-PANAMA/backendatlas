@echo off
:: ========================================
:: Script de Respaldo MongoDB a Dropbox (AUTOMÁTICO)
:: ========================================

:: Cambiar a la carpeta del proyecto
cd /d C:\backendatlas

:: Ejecutar el script y guardar TODO (éxitos y errores) en el log
echo ========================================== >> backup_log.txt
echo [AUTO] Inicio: %date% %time% >> backup_log.txt

node backupatlaswindows.js >> backup_log.txt 2>&1

:: Capturar el código de salida
if %errorlevel% equ 0 (
    echo [AUTO] Resultado: ✅ EXITO >> backup_log.txt
) else (
    echo [AUTO] Resultado: ❌ ERROR >> backup_log.txt
)
echo ========================================== >> backup_log.txt