@echo off
setlocal EnableExtensions DisableDelayedExpansion

set "CLOUDFLARED_EXE=C:\Users\Ahmi\Apps\cloudflared\cloudflared.exe"
set "TOKEN_FILE=C:\GenStudio\secrets\cloudflared.token"
set "LOG_DIR=C:\GenStudio\logs"
set "LOG_FILE=C:\GenStudio\logs\tunnel.log"

if not exist "%CLOUDFLARED_EXE%" (
  echo cloudflared.exe introuvable : C:\Users\Ahmi\Apps\cloudflared\cloudflared.exe 1>&2
  exit /b 1
)

if not exist "%TOKEN_FILE%" (
  echo Colle le jeton du tunnel dans C:\GenStudio\secrets\cloudflared.token
  exit /b 2
)

if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"
>>"%LOG_FILE%" echo [%DATE% %TIME%] Demarrage du connecteur Cloudflare.

"%CLOUDFLARED_EXE%" tunnel --no-autoupdate run --token-file "%TOKEN_FILE%" >>"%LOG_FILE%" 2>&1
exit /b %ERRORLEVEL%
