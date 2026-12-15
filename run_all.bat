@echo off
setlocal
cd /d "%~dp0"

rem Double-click for real data (Premier League 2015/16).
rem "run_all.bat fixture" uses the synthetic data instead (no download).
set "DATA_SCOPE=%~1"
if "%DATA_SCOPE%"=="" set "DATA_SCOPE=pl1516"
set "DB=data\build\scoutlens.duckdb"
if /i "%DATA_SCOPE%"=="fixture" set "DB=data\build\fixture-a\scoutlens.duckdb"

where node >nul 2>&1 || (echo Node 24 is not installed. & goto :fail)

rem If pnpm is not on the Windows PATH, have corepack (ships with Node) create it in a user folder.
set "COREPACK_ENABLE_DOWNLOAD_PROMPT=0"
where pnpm >nul 2>&1 && goto :have_pnpm
set "SHIMS=%LOCALAPPDATA%\ScoutLens\bin"
if not exist "%SHIMS%" mkdir "%SHIMS%"
call corepack enable --install-directory "%SHIMS%" pnpm || (echo Could not set up pnpm with corepack. & goto :fail)
set "PATH=%SHIMS%;%PATH%"
:have_pnpm

echo Installing dependencies...
call pnpm install || goto :fail

if not exist "%DB%" (
  echo Building %DATA_SCOPE% data. The first real-data build downloads about 1.2 GB.
  call pnpm data:build --scope=%DATA_SCOPE% || goto :fail
)

echo Starting the API and web app...
start "ScoutLens API" cmd /k pnpm --filter @scoutlens/api dev
start "ScoutLens Web" cmd /k pnpm --filter @scoutlens/web dev

set /a tries=0
:wait
curl -s -f -o nul http://localhost:3001/health && curl -s -f -o nul http://localhost:3000 && goto :ready
set /a tries+=1
if %tries% geq 60 (echo The app did not start. Check the API and Web windows for errors. & goto :fail)
ping -n 3 127.0.0.1 >nul
goto :wait

:ready
start "" http://localhost:3000
echo.
echo ScoutLens is running at http://localhost:3000
echo To stop it, close the "ScoutLens API" and "ScoutLens Web" windows.
ping -n 6 127.0.0.1 >nul
exit /b 0

:fail
pause
exit /b 1
