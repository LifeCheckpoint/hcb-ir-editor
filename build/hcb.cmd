@echo off
setlocal
set ELECTRON_RUN_AS_NODE=
"%~dp0hcb-ir-editor.exe" --agent %*
exit /b %errorlevel%
