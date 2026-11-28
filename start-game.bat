@echo off
setlocal
title Deck Builder
cd /d "%~dp0"

rem ---- 1. Opened from inside the ZIP? Windows copies only this one file to a temp folder, so the game is missing.
if not exist "%~dp0server.js" goto :unzip
set "HERE=%~dp0"
if not "%HERE:.zip\=%"=="%HERE%" goto :unzip

rem ---- 2. Node.js installed?
where node >nul 2>nul
if errorlevel 1 goto :nonode

rem ---- 3. Firewall: Windows blocks phones on networks it calls "Public", which includes every new phone hotspot.
set "PORT_NUM=8080"
if defined PORT set "PORT_NUM=%PORT%"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\allow-phones.ps1" -Check >nul 2>nul
if errorlevel 1 call :firewall

rem ---- 4. Start the game.
node server.js
echo.
echo  The game has stopped. You can close this window.
pause
exit /b

:firewall
echo.
echo  ======================================================================
echo   One-time setup: let the phones connect
echo  ======================================================================
echo.
echo   Windows Firewall blocks phones from reaching this laptop on many
echo   networks, and always on a phone hotspot. This adds one rule that lets
echo   only devices on the same wifi or hotspot in (nothing from the internet).
echo.
echo   Windows will ask "Do you want to allow this app to make changes?".
echo   Click Yes.
echo.
echo   Press Y to set it up now, or N to skip (it will ask again next time).
echo.
choice /c YN /n /t 30 /d N /m "  Set it up now? [Y/N] "
if errorlevel 2 (
  echo.
  echo   Skipped. If the phones can't load the page, close this window and start again, then press Y.
  echo.
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\allow-phones.ps1" -Port %PORT_NUM%
if errorlevel 1 (
  echo.
  echo   The firewall was not changed. The game still works on this laptop at http://localhost:%PORT_NUM%
  echo.
)
exit /b

:unzip
echo.
echo  ======================================================================
echo   Unzip the game first
echo  ======================================================================
echo.
echo   This was opened from inside the ZIP file, and the game can't run from there.
echo.
echo   1. Close this window.
echo   2. Find the ZIP in Downloads. Right-click it and choose "Extract All...",
echo      then click "Extract".
echo   3. Open the new folder that appears (not the ZIP) and double-click
echo      start-game.bat in there.
echo.
echo   Tip: keep that folder somewhere like Documents. Your saved game, names
echo   and photo cards live in it.
echo.
pause
exit /b 1

:nonode
echo.
echo   Node.js is not installed on this computer yet.
echo   Opening the download page now. Install the LTS version, then double-click this file again.
echo   (If you have just installed it, close this window and try again. If that still fails, restart the laptop.)
echo.
start https://nodejs.org/en/download
pause
exit /b 1
