@echo off
cd /d "%~dp0"
title Printopus AR demo
where node >nul 2>nul
if errorlevel 1 (
  echo May chua co Node.js. Hay cai ban LTS o https://nodejs.org roi chay lai file nay.
  start https://nodejs.org
  pause
  exit /b
)
if not exist node_modules (
  echo Dang cai thu vien lan dau, mat 1-3 phut...
  call npm install
  if errorlevel 1 (
    echo Cai thu vien bi loi.
    pause
    exit /b
  )
)
call npm start
pause
