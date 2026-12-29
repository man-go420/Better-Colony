@echo off
cd /d "%~dp0"
title Tidebound - keep open while playing
where node >nul 2>&1 || (echo Install Node.js 22 or newer first. & pause & exit /b 1)
node host.js
if errorlevel 1 pause
