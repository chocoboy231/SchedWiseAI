@echo off
rem =====================================================================
rem  SchedWiseAI - an unlocked copy of the database  (unlocked-copy.cmd)
rem  Double-click this file to look inside the database with DB Browser
rem  for SQLite. It asks for the database password, then writes
rem  data\schedwiseai-unlocked-copy.db: an ordinary SQLite copy, without
rem  the two-step sign-in keys and sign-in sessions. The locked database
rem  is only read, so SchedWiseAI may be running meanwhile.
rem  The copy is NOT locked: anyone who can open this computer's files can
rem  read it. Delete it when you are done, and empty the Recycle Bin.
rem  Until then, SchedWiseAI warns about it every time it starts.
rem  The same as:  start-server.cmd --unlocked-copy
rem =====================================================================
cd /d "%~dp0"
call "%~dp0start-server.cmd" --unlocked-copy %*
rem start-server.cmd already waits for a key after a problem; after a copy, wait here so the message can be read.
if not errorlevel 1 pause
