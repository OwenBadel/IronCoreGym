@echo off
title IronCore GymOS - Servidor Local
echo ============================================================
echo   IronCore GymOS - Sistema de Gestion de Gimnasios
echo ============================================================
echo.
if not exist "server\dist\index.js" (
  echo Compilando aplicacion por primera vez...
  call npm run build
)
echo Iniciando servidor en http://localhost:4000 ...
start "" "http://localhost:4000"
npm run start
pause
