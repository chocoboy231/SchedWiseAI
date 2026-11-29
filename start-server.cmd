@echo off
rem =====================================================================
rem  SchedWiseAI - start the app  (start-server.cmd)
rem  Double-click this file. It starts the SchedWiseAI server on this
rem  computer and opens the app in your browser. Keep this window open
rem  while you use SchedWiseAI, and close it to stop the server.
rem  The data is kept in data\schedwiseai.db, next to this file.
rem  Options are passed on to the server, e.g.  start-server.cmd --port 8081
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

rem The database is built into Node.js 22.13 and newer.
node -e "require('node:sqlite')" >nul 2>nul
if errorlevel 1 (
  echo SchedWiseAI needs Node.js 22.13 or newer. This computer has Node.js:
  node --version
  echo Download the LTS version from https://nodejs.org and install it,
  echo then double-click start-server.cmd again.
  echo.
  pause
  exit /b 1
)

node server\server.js --open %*
if errorlevel 1 pause
