@echo off
title Citroen Ami - Presentation 3D Interactive
start "" "http://localhost:8080"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port 8080
