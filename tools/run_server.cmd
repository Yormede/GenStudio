@echo off
rem Lance le serveur GenStudio (utilise par la tache planifiee GenStudio-Server)
cd /d C:\GenStudio\server
"C:\Program Files\nodejs\node.exe" --disable-warning=ExperimentalWarning src\index.mjs >> C:\GenStudio\logs\server.log 2>&1
