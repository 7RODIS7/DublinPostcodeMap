@echo off
setlocal
cd /d "%~dp0"

if not exist node_modules (
  call npm install
  if errorlevel 1 exit /b 1
)

if not exist public\data\dublin-postal-areas.geojson (
  call npm run fetch:districts
  if errorlevel 1 exit /b 1
)

call npm run build
if errorlevel 1 exit /b 1

call npm run preview -- --open
