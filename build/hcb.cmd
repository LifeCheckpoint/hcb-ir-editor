@echo off
setlocal
set ELECTRON_RUN_AS_NODE=
set "HCB_AGENT_ARGS=%*"
"%~dp0hcb-ir-editor.exe" --agent
exit /b %errorlevel%
