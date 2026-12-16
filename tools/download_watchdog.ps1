# Chien de garde : relance download_models.py si aucun octet recu pendant 90 s ; s'arrete quand le script affiche DONE.
$py = "C:\Users\Ahmi\AppData\Local\Comfy-Desktop\ComfyUI-Installs\ComfyUI\ComfyUI\.venv\Scripts\python.exe"
$env:HF_HUB_DISABLE_XET = "1"; $env:PYTHONIOENCODING = "utf-8"
for ($round = 0; $round -lt 30; $round++) {
  $p = Start-Process $py -ArgumentList "-u C:\GenStudio\tools\download_models.py" -PassThru -WindowStyle Hidden -RedirectStandardOutput "C:\GenStudio\logs\dl_round_out.log" -RedirectStandardError "C:\GenStudio\logs\dl_round_err.log"
  $last = (Get-NetAdapterStatistics | Measure-Object ReceivedBytes -Sum).Sum; $idle = 0
  while (-not $p.HasExited) {
    Start-Sleep 15
    $now = (Get-NetAdapterStatistics | Measure-Object ReceivedBytes -Sum).Sum
    if (($now - $last) -lt 2MB) { $idle += 15 } else { $idle = 0 }
    $last = $now
    if ($idle -ge 90) { Add-Content C:\GenStudio\logs\download.log "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') WATCHDOG relance (bloque)"; Stop-Process -Id $p.Id -Force; break }
  }
  if ((Get-Content C:\GenStudio\logs\download.log -Tail 1) -match 'DONE') { break }
  Start-Sleep 5
}
