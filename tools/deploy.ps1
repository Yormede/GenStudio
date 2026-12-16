# Deploie C:\GenStudio\deploy\gs.tgz puis redemarre le serveur (ComfyUI reste chargé)
cd C:\GenStudio; tar -xzf deploy\gs.tgz
Get-ChildItem C:\GenStudio\server\apps -Directory | ? { -not (Test-Path "$($_.FullName)\workflow.api.json") } | % { $src=(Get-Content "$($_.FullName)\app.json" -Raw | ConvertFrom-Json).source; Copy-Item "C:\GenStudio\workflows\api\$src.api.json" "$($_.FullName)\workflow.api.json" }
Stop-ScheduledTask GenStudio-Server -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ? { $_.CommandLine -match 'src\\index\.mjs' } | % { Stop-Process -Id $_.ProcessId -Force }
Start-Sleep 1; Start-ScheduledTask GenStudio-Server; Start-Sleep 4
Get-Content C:\GenStudio\logs\server.log -Tail 3

