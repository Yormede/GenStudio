[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$TokenPath = 'C:\GenStudio\secrets\cloudflared.token'
$LogPath = 'C:\GenStudio\logs\tunnel.log'
$TaskName = 'GenStudio-Tunnel'
$CloudflaredPath = 'C:\Users\Ahmi\Apps\cloudflared\cloudflared.exe'
$TunnelScriptPath = 'C:\GenStudio\tools\tunnel.cmd'

function Read-LogFromOffset {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][long]$Offset
    )

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        return ''
    }

    $stream = $null
    $reader = $null
    try {
        $stream = New-Object System.IO.FileStream(
            $Path,
            [System.IO.FileMode]::Open,
            [System.IO.FileAccess]::Read,
            [System.IO.FileShare]::ReadWrite
        )
        if ($Offset -gt $stream.Length) {
            $Offset = 0
        }
        [void]$stream.Seek($Offset, [System.IO.SeekOrigin]::Begin)
        $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8, $true)
        return $reader.ReadToEnd()
    }
    catch {
        return ''
    }
    finally {
        if ($null -ne $reader) {
            $reader.Dispose()
        }
        elseif ($null -ne $stream) {
            $stream.Dispose()
        }
    }
}

if (-not (Test-Path -LiteralPath $CloudflaredPath -PathType Leaf)) {
    throw "cloudflared.exe introuvable : $CloudflaredPath"
}
if (-not (Test-Path -LiteralPath $TunnelScriptPath -PathType Leaf)) {
    throw "Script tunnel introuvable : $TunnelScriptPath"
}

$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($null -eq $task) {
    throw "Tache planifiee introuvable : $TaskName"
}

$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$secureToken = Read-Host -AsSecureString 'Colle le jeton du tunnel'
if ($null -eq $secureToken -or $secureToken.Length -eq 0) {
    throw 'Jeton vide.'
}

$tokenDirectory = Split-Path -Path $TokenPath -Parent
New-Item -ItemType Directory -Path $tokenDirectory -Force | Out-Null
$temporaryPath = Join-Path $tokenDirectory ('.cloudflared.token.' + [Guid]::NewGuid().ToString('N') + '.tmp')
$bstr = [IntPtr]::Zero
$plainToken = $null

try {
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
    $plainToken = [System.Runtime.InteropServices.Marshal]::PtrToStringUni($bstr).Trim()
    if ([string]::IsNullOrWhiteSpace($plainToken)) {
        throw 'Jeton vide.'
    }

    New-Item -ItemType File -Path $temporaryPath | Out-Null
    $grant = '{0}:(F)' -f $identity
    & icacls.exe $temporaryPath /inheritance:r /grant:r $grant /Q | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Impossible de restreindre les droits du fichier de jeton (icacls code $LASTEXITCODE)."
    }

    $utf8WithoutBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($temporaryPath, $plainToken, $utf8WithoutBom)
    Move-Item -LiteralPath $temporaryPath -Destination $TokenPath -Force
}
finally {
    if (Test-Path -LiteralPath $temporaryPath -PathType Leaf) {
        Remove-Item -LiteralPath $temporaryPath -Force -ErrorAction SilentlyContinue
    }
    if ($bstr -ne [IntPtr]::Zero) {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
    $plainToken = $null
    $secureToken.Dispose()
}

if ($task.Settings.Enabled -eq $false) {
    Enable-ScheduledTask -TaskName $TaskName | Out-Null
}

$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop
if ($task.State -eq 'Running') {
    Stop-ScheduledTask -TaskName $TaskName
    $deadline = (Get-Date).AddSeconds(5)
    do {
        Start-Sleep -Milliseconds 250
        $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop
    }
    while ($task.State -eq 'Running' -and (Get-Date) -lt $deadline)
    if ($task.State -eq 'Running') {
        throw "Impossible d'arreter la tache existante : $TaskName"
    }
}

$logOffset = 0L
if (Test-Path -LiteralPath $LogPath -PathType Leaf) {
    $logOffset = (Get-Item -LiteralPath $LogPath).Length
}

Start-ScheduledTask -TaskName $TaskName
Start-Sleep -Seconds 15

$newLog = Read-LogFromOffset -Path $LogPath -Offset $logOffset
if ($newLog.Contains('Registered tunnel connection')) {
    Write-Output ("Tunnel connect" + [char]0x00E9)
}
elseif (Test-Path -LiteralPath $LogPath -PathType Leaf) {
    Get-Content -LiteralPath $LogPath -Encoding UTF8 -Tail 20 | ForEach-Object {
        Write-Output $_
    }
}
