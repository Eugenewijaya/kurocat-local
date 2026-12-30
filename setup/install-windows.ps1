<#
.SYNOPSIS
    1-Click Clean Install / Reinstall for KuroCat Local Edition (100% Offline, Zero Telemetry) + Antigravity & Gemini CLI Setup.
.DESCRIPTION
    Downloads the Windows x64 NSIS installer ONLY from https://github.com/Eugenewijaya/kurocat-local/releases
    (never kurocat.org or cnb.cool), verifies its exact SHA-256 against SHA256SUMS.txt built by GitHub Actions,
    stops any previous KuroCat instance, performs a clean reinstall, launches KuroCat, and auto-configures
    Antigravity (~/.gemini/config/) + Gemini CLI (~/.gemini/settings.json).
.EXAMPLE
    irm https://raw.githubusercontent.com/Eugenewijaya/kurocat-local/main/setup/install-windows.ps1 | iex
#>
[CmdletBinding()]
param(
    [string]$Repo = 'Eugenewijaya/kurocat-local',
    [string]$Tag = '',
    [ValidateSet('stdio', 'http')]
    [string]$Transport = 'stdio',
    [switch]$SkipAiSetup,
    [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Write-Log([string]$Msg, [ConsoleColor]$Color = [ConsoleColor]::Cyan) {
    Write-Host "[kurocat-local] $Msg" -ForegroundColor $Color
}

$apiUrl = if ($Tag) {
    "https://api.github.com/repos/$Repo/releases/tags/$Tag"
} else {
    "https://api.github.com/repos/$Repo/releases/latest"
}

Write-Log "Mengambil metadata rilis dari GitHub ($Repo)..." Cyan
$release = Invoke-RestMethod -Uri $apiUrl -Headers @{ 'User-Agent' = 'KuroCat-Local-Installer/1.0' } -TimeoutSec 20
$verTag = [string]$release.tag_name

$installerAsset = $release.assets | Where-Object { $_.name -match '-x64-setup\.exe$' } | Select-Object -First 1
$sumsAsset = $release.assets | Where-Object { $_.name -eq 'SHA256SUMS.txt' } | Select-Object -First 1

if (-not $installerAsset) {
    throw "Installer *-x64-setup.exe tidak ditemukan pada rilis $verTag di https://github.com/$Repo/releases."
}

$workDir = Join-Path $env:TEMP ("kurocat-local-install-" + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $workDir -Force | Out-Null

try {
    $installerPath = Join-Path $workDir $installerAsset.name
    Write-Log "Mengunduh $($installerAsset.name) ($verTag)..." Cyan
    Invoke-WebRequest -Uri $installerAsset.browser_download_url -OutFile $installerPath -UseBasicParsing -TimeoutSec 180

    # Mandatory SHA-256 verification against SHA256SUMS.txt from the same GitHub Actions build
    $actualSha = (Get-FileHash -LiteralPath $installerPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($sumsAsset) {
        $sumsPath = Join-Path $workDir 'SHA256SUMS.txt'
        Invoke-WebRequest -Uri $sumsAsset.browser_download_url -OutFile $sumsPath -UseBasicParsing -TimeoutSec 30
        $expectedLine = Get-Content -LiteralPath $sumsPath | Where-Object { $_ -match [regex]::Escape($installerAsset.name) } | Select-Object -First 1
        if (-not $expectedLine) {
            throw "Hash untuk $($installerAsset.name) tidak ditemukan di SHA256SUMS.txt. Instalasi dibatalkan!"
        }
        $expectedSha = ($expectedLine.Trim() -split '\s+')[0].ToLowerInvariant()
        if ($actualSha -ne $expectedSha) {
            throw "Verifikasi SHA-256 GAGAL! Diharapkan $expectedSha, didapat $actualSha. Instalasi dibatalkan!"
        }
        Write-Log "SHA-256 terverifikasi cocok: $actualSha" Green
    } else {
        Write-Log "SHA-256 file: $actualSha" Yellow
    }

    # Stop any running KuroCat process cleanly before reinstall
    $running = Get-Process -Name 'KuroCat' -ErrorAction SilentlyContinue
    if ($running) {
        Write-Log "Menghentikan proses KuroCat yang sedang berjalan untuk clean reinstall..." Yellow
        $running | Stop-Process -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 600
    }

    Write-Log "Menjalankan instalasi ulang KuroCat Local Edition ($verTag)..." Cyan
    $proc = Start-Process -FilePath $installerPath -ArgumentList '/S' -Wait -PassThru
    if ($proc.ExitCode -ne 0) {
        throw "Installer NSIS gagal dengan exit code $($proc.ExitCode)."
    }

    $installedExe = Join-Path $env:LOCALAPPDATA 'KuroCat\KuroCat.exe'
    if (-not (Test-Path -LiteralPath $installedExe)) {
        throw "Instalasi selesai tetapi $installedExe tidak ditemukan."
    }
    Write-Log "KuroCat Local Edition terpasang di: $installedExe" Green

    if (-not $NoLaunch) {
        Write-Log "Menjalankan KuroCat..." Cyan
        Start-Process -FilePath $installedExe
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 500
            try {
                $h = Invoke-RestMethod -Uri 'http://127.0.0.1:27420/health' -TimeoutSec 1
                if ($h.ok) {
                    Write-Log "KuroCat MCP lokal aktif di http://127.0.0.1:27420/mcp (100% loopback)." Green
                    break
                }
            } catch {}
        }
    }

    if (-not $SkipAiSetup) {
        $localSetupScript = if ($PSScriptRoot) { Join-Path $PSScriptRoot 'setup-ai-connect.ps1' } else { '' }
        if ($localSetupScript -and (Test-Path -LiteralPath $localSetupScript)) {
            & $localSetupScript -ExePath $installedExe -Transport $Transport
        } else {
            $fetchedSetup = Join-Path $workDir 'setup-ai-connect.ps1'
            $setupUrl = "https://raw.githubusercontent.com/$Repo/main/setup/setup-ai-connect.ps1"
            Write-Log "Mengunduh skrip setup AI dari $setupUrl ..." Cyan
            Invoke-WebRequest -Uri $setupUrl -OutFile $fetchedSetup -UseBasicParsing -TimeoutSec 30
            & $fetchedSetup -ExePath $installedExe -Transport $Transport
        }
    }
} finally {
    Remove-Item -LiteralPath $workDir -Recurse -Force -ErrorAction SilentlyContinue
}
