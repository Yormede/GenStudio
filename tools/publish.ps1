# Publie GenStudio sur GitHub (public) apres verification anti-secrets.
#   powershell -NoProfile -ExecutionPolicy Bypass -File C:\GenStudio\tools\publish.ps1 -Message "texte du commit"
# Refuse de pousser si un fichier suivi contient un secret probable ou une donnee privee.
param([string]$Message = "mise a jour")
$ErrorActionPreference = 'Continue'
Set-Location C:\GenStudio
git add -A
$files = git diff --cached --name-only --diff-filter=ACMR
$pat = 'gho_[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|hf_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{30,}\.[A-Za-z0-9_-]{10,}|tailbac9ee|cfargotunnel\.com/[A-Za-z0-9]|TunnelSecret|AccountTag'
$forbidden = '^(data|secrets|logs|backups|dl_stage|bench)/|\.(db|sqlite|token|pem|key)$|(^|/)\.env'
$bad = @()
foreach ($f in $files) {
  if ($f -match $forbidden) { $bad += "fichier interdit : $f"; continue }
  if (-not (Test-Path $f)) { continue }
  if ($f -eq 'tools/publish.ps1') { continue }   # contient les motifs de detection eux-memes
  if ((Get-Item $f).Length -gt 5MB) { $bad += "fichier trop gros (>5 Mo) : $f"; continue }
  $hit = Select-String -CaseSensitive -Path $f -Pattern $pat -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($hit) { $bad += "secret probable : ${f}:$($hit.LineNumber)" }
}
if ($bad.Count) {
  git reset -q
  Write-Host "PUBLICATION BLOQUEE :" -ForegroundColor Red
  $bad | ForEach-Object { Write-Host "  $_" }
  exit 1
}
if (-not (git diff --cached --name-only)) { Write-Host "Rien a publier."; exit 0 }
git -c user.name=Yormede -c user.email=Yormede@users.noreply.github.com commit -q -m $Message
git push -q origin main 2>&1 | Out-Host
if ($LASTEXITCODE -ne 0) { Write-Host "Push echoue" -ForegroundColor Red; exit 1 }
Write-Host ("Publie : " + (git log --oneline -1))
