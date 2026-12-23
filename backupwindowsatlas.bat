  @echo off
:: ========================================
:: Script de Respaldo MongoDB a Dropbox
:: ========================================

echo.
echo ========================================
echo   RESPALDO MONGODB ATLAS - DROPBOX
echo ========================================
echo.
echo Fecha y hora: %date% %time%
echo.

:: Cambiar a la carpeta del proyecto
cd /d C:\backendatlas

:: Ejecutar el script de Node.js y capturar el resultado
echo [1/2] Ejecutando respaldo de base de datos...
echo.

node backupatlaswindows.js

:: Capturar el código de salida del script
if %errorlevel% equ 0 (
    echo.
    echo ========================================
    echo   ✅ RESPALDO EXITOSO
    echo ========================================
    echo.
    echo El archivo se ha subido correctamente a Dropbox.
    echo Revisa tu carpeta: /MongoBackups
    echo.
    echo Registro guardado en: backup_log.txt
    echo.
) else (
    echo.
    echo ========================================
    echo   ❌ ERROR EN EL RESPALDO
    echo ========================================
    echo.
    echo Hubo un problema al ejecutar el respaldo.
    echo Revisa el archivo backup_log.txt para más detalles.
    echo.
)

:: Guardar en el log
echo ========================================== >> backup_log.txt
echo Fecha: %date% %time% >> backup_log.txt
if %errorlevel% equ 0 (
    echo Resultado: EXITO >> backup_log.txt
) else (
    echo Resultado: ERROR >> backup_log.txt
)
echo ========================================== >> backup_log.txt

:: Pausa para que el usuario pueda leer el mensaje
echo.
echo Presiona cualquier tecla para cerrar esta ventana...
pause >nul