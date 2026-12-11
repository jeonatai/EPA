@echo off
setlocal
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0]) < 24 ? 1 : 0)" 2>nul
if errorlevel 1 (
  echo Instale o Node.js 24 ou superior em https://nodejs.org/ e abra este arquivo novamente.
  pause
  exit /b 1
)
node dev.mjs --open
if errorlevel 1 pause
