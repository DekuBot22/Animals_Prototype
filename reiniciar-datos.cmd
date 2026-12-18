@rem // Feature ARRANQUE
@echo off
setlocal
chcp 65001 >nul
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" 2>nul
if errorlevel 1 (
  echo Se necesita Node.js 22 o superior. Instale Node.js y abra de nuevo esta ventana.
  pause
  exit /b 1
)
node "%~dp0arranque\reiniciar-datos.mjs" %*
if errorlevel 1 (
  pause
  exit /b 1
)
pause
exit /b 0
