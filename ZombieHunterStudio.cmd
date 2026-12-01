@echo off
rem Zombie Hunter Studio (server mode): double-click to open. Needs Node.js 20+; the first run installs packages and builds the page.
setlocal
cd /d "%~dp0template-project\studio"
where node >nul 2>nul
if errorlevel 1 ( echo [Loi] Chua cai Node.js 20+: https://nodejs.org & pause & exit /b 1 )
if not exist node_modules ( call npm ci || ( pause & exit /b 1 ) )
if not exist dist\ZombieHunter.server.html ( call npm run build:server || ( pause & exit /b 1 ) )
if "%PORT%"=="" set PORT=5191
start "" http://127.0.0.1:%PORT%/
node tools\studio-server.mjs --port %PORT%
endlocal
