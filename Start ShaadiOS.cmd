@echo off
setlocal
cd /d "%~dp0"
python scripts\local_studio.py
if errorlevel 1 pause
