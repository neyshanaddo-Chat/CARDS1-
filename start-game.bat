@echo off
title Home Deck Builder
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is not installed on this computer yet.
  echo  Opening the download page now. Install the LTS version, then double-click this file again.
  echo.
  start https://nodejs.org/en/download
  pause
  exit /b
)
node server.js
pause
