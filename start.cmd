@echo off
setlocal
title Bulut Solar Vision
cd /d "%~dp0"
where node >nul 2>nul || set "PATH=%USERPROFILE%\nodejs;%PATH%"
where node >nul 2>nul || (
  echo Node.js 26 LTS was not found. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)
node tools\start.mjs %*
if errorlevel 1 pause
