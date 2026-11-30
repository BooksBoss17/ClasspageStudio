@echo off
cd /d "%~dp0"
if "%~1"=="" (
  python -X utf8 studio.py
) else (
  python -X utf8 studio.py --open "%~f1"
)
if errorlevel 1 pause
