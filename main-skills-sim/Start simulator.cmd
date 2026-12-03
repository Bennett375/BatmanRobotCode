@echo off
rem Double-click this file to use the simulator.
rem It starts the small server in model-3d\serve.ps1 and opens the page in your browser.
rem Leave the window open while you use the simulator; close it to stop the server.
title Main Skills Sim server
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "model-3d\serve.ps1" -Port 8123 -Open
if %errorlevel%==2 timeout /t 4 >nul & exit /b 0
if not %errorlevel%==0 echo. & echo The server stopped with an error. The message is above. & pause
