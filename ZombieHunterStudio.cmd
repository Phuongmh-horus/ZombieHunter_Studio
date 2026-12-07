@echo off
rem Open the live Studio. Standalone HTML is built separately with npm run build.
setlocal
cd /d "%~dp0studio"
where node >nul 2>nul
if errorlevel 1 ( echo [Loi] Chua cai Node.js 20+: https://nodejs.org & pause & exit /b 1 )
if not exist node_modules ( call npm ci || ( pause & exit /b 1 ) )
if "%PORT%"=="" set PORT=5159
powershell -NoProfile -Command "try { if ((Invoke-RestMethod 'http://127.0.0.1:%PORT%/api/info' -TimeoutSec 1).studio -eq 'zombie-hunter') { exit 0 } } catch {}; exit 1"
if errorlevel 1 (
  start "Zombie Hunter Studio server" /min node tools\studio-server.mjs --port %PORT%
  powershell -NoProfile -Command "for ($i = 0; $i -lt 20; $i++) { try { if ((Invoke-RestMethod 'http://127.0.0.1:%PORT%/api/info' -TimeoutSec 1).studio -eq 'zombie-hunter') { exit 0 } } catch {}; Start-Sleep -Milliseconds 250 }; exit 1"
  if errorlevel 1 ( echo [Loi] Studio khong khoi dong duoc tren cong %PORT%. & exit /b 1 )
)
start "" http://127.0.0.1:%PORT%/
endlocal
