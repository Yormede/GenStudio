# GenStudio — icône dans la zone de notification de Windows (icônes cachées).
# Clic droit : lancer, mettre en pause, arrêter (mode jeu), redémarrer, ouvrir.
# Double-clic : ouvre GenStudio. Lancée à l'ouverture de session par la tâche GenStudio-Tray.
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$mutex = New-Object System.Threading.Mutex($false, 'Local\GenStudioTray')
if (-not $mutex.WaitOne(0)) { exit }

$root = 'C:\GenStudio'
$gs = Join-Path $root 'tools\gs.ps1'
$port = 8787
if (Test-Path "$root\config.json") { try { $c = Get-Content "$root\config.json" -Raw | ConvertFrom-Json; if ($c.port) { $port = [int]$c.port } } catch {} }
$base = "http://127.0.0.1:$port"
$public = 'https://genstudio.yormede.fr'

function Get-Token { try { (Get-Content "$root\secrets\local.token" -Raw).Trim() } catch { '' } }

$script:icons = @{}
function Get-DotIcon([string]$key, [int[]]$rgb, [bool]$linkDown) {
  $k = "$key-$linkDown"
  if ($script:icons.ContainsKey($k)) { return $script:icons[$k] }
  $bmp = New-Object System.Drawing.Bitmap 32, 32
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb($rgb[0], $rgb[1], $rgb[2]))), 1, 1, 30, 30)
  $font = New-Object System.Drawing.Font('Segoe UI', 17, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center; $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $g.DrawString('G', $font, [System.Drawing.Brushes]::White, (New-Object System.Drawing.RectangleF(0, 1, 32, 32)), $sf)
  if ($linkDown) {
    $g.FillEllipse([System.Drawing.Brushes]::White, 18, 18, 14, 14)
    $g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(220, 38, 38))), 20, 20, 10, 10)
  }
  $g.Dispose()
  $ico = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
  $script:icons[$k] = $ico
  return $ico
}

function Run-Bg([string]$code) {
  $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($code))
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -EncodedCommand $enc"
}
$startOn = "& '$gs' start | Out-Null; for (`$i = 0; `$i -lt 45; `$i++) { Start-Sleep 2; & '$gs' on | Out-Null; if (`$LASTEXITCODE -eq 0) { break } }"

$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = Get-DotIcon 'down' @(220, 38, 38) $false
$notify.Text = 'GenStudio'
$notify.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
function Add-Item([string]$text, [scriptblock]$action) {
  $it = New-Object System.Windows.Forms.ToolStripMenuItem($text)
  if ($action) { $it.add_Click($action) }
  [void]$menu.Items.Add($it); return $it
}
function Add-Sep { [void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator)) }

$miState = Add-Item 'GenStudio : …' $null
$miState.Enabled = $false
$miState.Font = New-Object System.Drawing.Font($menu.Font, [System.Drawing.FontStyle]::Bold)
$miInfo = Add-Item '' $null; $miInfo.Enabled = $false
$miLink = Add-Item '' $null; $miLink.Enabled = $false
Add-Sep
$miOn = Add-Item 'Lancer (en ligne)' { if ($script:last) { Run-Bg "& '$gs' on" } else { Run-Bg $startOn } }
$miPause = Add-Item 'Mettre en pause' { Run-Bg "& '$gs' pause" }
$miOff = Add-Item 'Arrêter (mode jeu, libère la VRAM)' { Run-Bg "& '$gs' off" }
Add-Sep
$miRestart = Add-Item 'Redémarrer le serveur' { Run-Bg ("& '$gs' stop | Out-Null; Start-Sleep 3; " + $startOn) }
$miKill = Add-Item 'Arrêter complètement le serveur' {
  $r = [System.Windows.Forms.MessageBox]::Show("Arrêter complètement GenStudio ?`nLe lien $public ne répondra plus jusqu'au prochain lancement.", 'GenStudio', 'YesNo', 'Question')
  if ($r -eq 'Yes') { Run-Bg "& '$gs' stop" }
}
Add-Sep
[void](Add-Item 'Ouvrir GenStudio' { Start-Process $base })
[void](Add-Item 'Ouvrir genstudio.yormede.fr' { Start-Process $public })
[void](Add-Item 'Ouvrir les journaux' { Start-Process explorer.exe "$root\logs" })
Add-Sep
[void](Add-Item "Quitter l'icône" { $timer.Stop(); $notify.Visible = $false; $notify.Dispose(); [System.Windows.Forms.Application]::Exit() })
$notify.ContextMenuStrip = $menu
$notify.add_DoubleClick({ Start-Process $base })

$script:last = $null
$script:linkWasUp = $null
function Refresh {
  $s = $null
  try { $s = Invoke-RestMethod "$base/local/state" -Headers @{ 'x-local-token' = (Get-Token) } -TimeoutSec 3 } catch { $s = $null }
  $script:last = $s
  if (-not $s) {
    $notify.Icon = Get-DotIcon 'down' @(220, 38, 38) $false
    $miState.Text = 'GenStudio : serveur éteint'
    $miInfo.Text = 'Clique sur « Lancer » pour le démarrer'
    $miLink.Text = 'Lien public : indisponible'
    $tip = 'GenStudio : serveur éteint'
    $miOn.Enabled = $true; $miPause.Enabled = $false; $miOff.Enabled = $false; $miRestart.Enabled = $true; $miKill.Enabled = $false
  } else {
    $linkUp = [bool]($s.tunnel -and $s.tunnel.connected)
    switch ($s.state) {
      'online' { $label = 'en ligne'; $key = 'on'; $rgb = @(22, 163, 74); if ($s.queue -gt 0) { $label = "en ligne, $($s.queue) rendu(s) en file"; $key = 'busy'; $rgb = @(37, 99, 235) } }
      'paused' { $label = 'en pause'; $key = 'pause'; $rgb = @(217, 119, 6) }
      default  { $label = 'arrêté (mode jeu)'; $key = 'off'; $rgb = @(107, 114, 128) }
    }
    $notify.Icon = Get-DotIcon $key $rgb (-not $linkUp)
    $miState.Text = "GenStudio : $label"
    $gpuTxt = ''
    if ($s.gpu -and $s.gpu.memTotal) { $gpuTxt = ('GPU {0:N1}/{1:N0} Go, {2} °C' -f ($s.gpu.memUsed / 1024), ($s.gpu.memTotal / 1024), [math]::Round($s.gpu.temp)) }
    $llmTxt = ''; if ($s.llm -and $s.llm -ne 'stopped') { $llmTxt = " · LLM : $($s.llm)" }
    $miInfo.Text = "File : $($s.queue) · $gpuTxt$llmTxt"
    $miLink.Text = if ($linkUp) { 'Lien public : OK (genstudio.yormede.fr)' } elseif ($s.tunnel -and $s.tunnel.enabled) { 'Lien public : reconnexion en cours…' } else { 'Lien public : désactivé' }
    $tip = "GenStudio : $label" + $(if ($linkUp) { '' } else { ' · lien coupé' })
    $miOn.Enabled = ($s.state -ne 'online'); $miPause.Enabled = ($s.state -ne 'paused'); $miOff.Enabled = ($s.state -ne 'offline')
    $miRestart.Enabled = $true; $miKill.Enabled = $true
    if ($null -ne $script:linkWasUp -and $script:linkWasUp -ne $linkUp) {
      if ($linkUp) { $notify.ShowBalloonTip(3000, 'GenStudio', 'Lien public rétabli : genstudio.yormede.fr', 'Info') }
      else { $notify.ShowBalloonTip(3000, 'GenStudio', 'Lien public coupé, reconnexion automatique en cours.', 'Warning') }
    }
    $script:linkWasUp = $linkUp
  }
  if ($tip.Length -gt 63) { $tip = $tip.Substring(0, 63) }
  $notify.Text = $tip
}

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 5000
$timer.add_Tick({ Refresh })
$menu.add_Opening({ Refresh })
Refresh
$timer.Start()
[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex()