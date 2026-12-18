# GenStudio - controle local rapide
#   gs on      -> serveur en ligne (ComfyUI redemarre au prochain rendu)
#   gs pause   -> garde ComfyUI charge, n'execute plus la file
#   gs off     -> mode jeu : coupe ComfyUI et libere la VRAM (la file est conservee)
#   gs status  -> etat, file, GPU
param([Parameter(Position = 0)][ValidateSet('on', 'off', 'pause', 'status', 'start', 'stop')][string]$cmd = 'status')
$root = 'C:\GenStudio'
$token = (Get-Content "$root\secrets\local.token" -Raw).Trim()
$cfg = @{ port = 8787 }
if (Test-Path "$root\config.json") { $c = Get-Content "$root\config.json" -Raw | ConvertFrom-Json; if ($c.port) { $cfg.port = $c.port } }
$base = "http://127.0.0.1:$($cfg.port)"
$h = @{ 'x-local-token' = $token }

function Show-Notif($title, $text) {
  try {
    Add-Type -AssemblyName System.Windows.Forms
    $n = New-Object System.Windows.Forms.NotifyIcon
    $n.Icon = [System.Drawing.SystemIcons]::Information; $n.Visible = $true
    $n.ShowBalloonTip(3000, $title, $text, 'Info'); Start-Sleep -Milliseconds 3200; $n.Dispose()
  } catch {}
}

switch ($cmd) {
  'start' { Start-ScheduledTask -TaskName 'GenStudio-Server'; Write-Host 'Serveur GenStudio demarre.'; return }
  'stop' {
    try { Invoke-RestMethod -Method Post "$base/local/state/offline" -Headers $h -TimeoutSec 30 | Out-Null } catch {}
    Stop-ScheduledTask -TaskName 'GenStudio-Server' -ErrorAction SilentlyContinue
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'GenStudio\\server|src\\index\.mjs' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" | Where-Object { $_.CommandLine -like '*GenStudio\secrets\cloudflared.token*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    Write-Host 'Serveur GenStudio arrete.'; return
  }
}
try {
  if ($cmd -eq 'status') { $r = Invoke-RestMethod "$base/local/state" -Headers $h -TimeoutSec 10 }
  else {
    $state = @{ on = 'online'; off = 'offline'; pause = 'paused' }[$cmd]
    $r = Invoke-RestMethod -Method Post "$base/local/state/$state" -Headers $h -TimeoutSec 60
    $label = @{ online = 'En ligne'; offline = 'Coupe (mode jeu) - VRAM liberee'; paused = 'En pause' }[$r.state]
    Show-Notif 'GenStudio' $label
  }
  $r | ConvertTo-Json -Depth 4
} catch {
  Write-Host "GenStudio ne repond pas sur $base : $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "Lance 'gs start' pour demarrer le serveur."
  exit 1
}
