@echo off
rem =====================================================================
rem  SchedWiseAI - start the app  (start-server.cmd)
rem  Double-click this file. It asks, in this window, for the database
rem  password (the first time, it asks you to choose one), then starts
rem  the SchedWiseAI server on this computer and opens the app in your
rem  browser. Keep this window open while you use SchedWiseAI, and close
rem  it to stop the server.
rem  The data is kept in data\schedwiseai.db, next to this file, locked
rem  with that password. To change it:  start-server.cmd --change-password
rem  Other options are passed on to the server, e.g.  start-server.cmd --port 8081
rem =====================================================================
title SchedWiseAI server
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo SchedWiseAI needs Node.js, which is not installed on this computer.
  echo Download the LTS version from https://nodejs.org and install it,
  echo then double-click start-server.cmd again.
  echo.
  pause
  exit /b 1
)

rem The locked database needs Node.js 24.16 or newer (26 recommended). On an
rem older one, server\node-check.js says which Node.js to install, before any
rem password is asked. (--no-warnings: no "experimental feature" line here.)
node --no-warnings server\node-check.js
if errorlevel 1 (
  echo.
  pause
  exit /b 1
)

node server\server.js --open %*
if errorlevel 1 pause
