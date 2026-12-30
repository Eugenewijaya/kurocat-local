<#
.SYNOPSIS
    100% Open-Source Local AI Setup for KuroCat Local Edition (Antigravity + Gemini CLI).
.DESCRIPTION
    Safely merges KuroCat MCP & Lifecycle Hook configuration into:
      1) Antigravity global config:
         - ~/.gemini/config/mcp_config.json  (MCP server "kurocat")
         - ~/.gemini/config/hooks.json       (Hook group "kurocat-companion": SessionStart, PreInvocation, PostToolUse, Stop)
      2) Gemini CLI global config:
         - ~/.gemini/settings.json           (MCP server "kurocat" + BeforeAgent/BeforeTool/AfterTool/AfterAgent/Notification/SessionEnd hooks)

    All existing MCP servers and hooks are preserved. Timestamped .bak backups are created before any edit.
    100% local loopback only (127.0.0.1:27420) — zero external servers contacted.
#>
[CmdletBinding()]
param(
    [string]$ExePath = '',
    [ValidateSet('stdio', 'http')]
    [string]$Transport = 'stdio',
    [int]$McpPort = 27420,
    [switch]$SkipAntigravity,
    [switch]$SkipGeminiCli,
    [switch]$SkipSelfTest
)

$ErrorActionPreference = 'Stop'

function Write-Step([string]$Msg, [ConsoleColor]$Color = [ConsoleColor]::Cyan) {
    Write-Host "[kurocat-local] $Msg" -ForegroundColor $Color
}

function Resolve-KuroCatExe([string]$OverridePath) {
    if ($OverridePath -and (Test-Path -LiteralPath $OverridePath)) {
        return (Resolve-Path -LiteralPath $OverridePath).Path
    }
    $candidates = @(
        (Join-Path $env:LOCALAPPDATA 'KuroCat\KuroCat.exe'),
        (Join-Path $env:ProgramFiles 'KuroCat\KuroCat.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'KuroCat\KuroCat.exe')
    )
    foreach ($c in $candidates) {
        if ($c -and (Test-Path -LiteralPath $c)) {
            return (Resolve-Path -LiteralPath $c).Path
        }
    }
    throw "KuroCat.exe tidak ditemukan. Jalankan setup/install-windows.ps1 terlebih dahulu atau berikan parameter -ExePath."
}

function Read-JsonAsHashtable([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) {
        return @{}
    }
    $raw = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
    if ([string]::IsNullOrWhiteSpace($raw)) {
        return @{}
    }
    $obj = $raw | ConvertFrom-Json
    return (ConvertTo-OrderedMap $obj)
}

function ConvertTo-OrderedMap($InputObj) {
    if ($null -eq $InputObj) { return $null }
    if ($InputObj -is [System.Collections.IDictionary]) {
        $map = [ordered]@{}
        foreach ($k in $InputObj.Keys) {
            $map[$k] = ConvertTo-OrderedMap $InputObj[$k]
        }
        return $map
    }
    if ($InputObj -is [System.Management.Automation.PSCustomObject]) {
        $map = [ordered]@{}
        foreach ($p in $InputObj.PSObject.Properties) {
            $map[$p.Name] = ConvertTo-OrderedMap $p.Value
        }
        return $map
    }
    if ($InputObj -is [System.Collections.IEnumerable] -and -not ($InputObj -is [string])) {
        $list = New-Object System.Collections.ArrayList
        foreach ($item in $InputObj) {
            [void]$list.Add((ConvertTo-OrderedMap $item))
        }
        return ,$list.ToArray()
    }
    return $InputObj
}

function Write-JsonSafely([string]$Path, $Data) {
    $dir = Split-Path -Parent $Path
    if ($dir -and -not (Test-Path -LiteralPath $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
    if (Test-Path -LiteralPath $Path) {
        $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
        $bak = "$Path.bak.$stamp"
        Copy-Item -LiteralPath $Path -Destination $bak -Force
        Write-Step "Backup dibuat: $bak" DarkGray
    }
    $json = $Data | ConvertTo-Json -Depth 16
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $json + "`n", $utf8NoBom)
}

function Is-KuroCatHookCommand([string]$Cmd) {
    if ([string]::IsNullOrWhiteSpace($Cmd)) { return $false }
    return ($Cmd -match '(?i)kurocat(\.exe)?.*--hook')
}

function Merge-GeminiCliEventGroup($ExistingList, $NewGroup) {
    $kept = New-Object System.Collections.ArrayList
    if ($null -ne $ExistingList) {
        foreach ($grp in @($ExistingList)) {
            if ($grp -is [System.Collections.IDictionary] -and $grp.Contains('hooks')) {
                $filteredHooks = @()
                foreach ($h in @($grp['hooks'])) {
                    $cmd = if ($h -is [System.Collections.IDictionary] -and $h.Contains('command')) { [string]$h['command'] } else { '' }
                    $hName = if ($h -is [System.Collections.IDictionary] -and $h.Contains('name')) { [string]$h['name'] } else { '' }
                    if (-not (Is-KuroCatHookCommand $cmd) -and $hName -ne 'kurocat') {
                        $filteredHooks += ,$h
                    }
                }
                if ($filteredHooks.Count -gt 0) {
                    $grp['hooks'] = $filteredHooks
                    [void]$kept.Add($grp)
                }
            } else {
                [void]$kept.Add($grp)
            }
        }
    }
    [void]$kept.Add($NewGroup)
    return ,$kept.ToArray()
}

$kuroExe = Resolve-KuroCatExe $ExePath
Write-Step "Menggunakan KuroCat.exe: $kuroExe (Transport MCP: $Transport, Port loopback: 127.0.0.1:$McpPort)" Green

$homeDir = $env:USERPROFILE
$geminiDir = Join-Path $homeDir '.gemini'
$agyConfigDir = Join-Path $geminiDir 'config'

# Build MCP server definition (Stdio works even before GUI launches & syncs live over 127.0.0.1:27420)
$mcpDefAntigravity = if ($Transport -eq 'http') {
    [ordered]@{ url = "http://127.0.0.1:$McpPort/mcp" }
} else {
    [ordered]@{ command = $kuroExe; args = @('--mcp') }
}

$mcpDefGeminiCli = if ($Transport -eq 'http') {
    [ordered]@{ httpUrl = "http://127.0.0.1:$McpPort/mcp" }
} else {
    [ordered]@{ command = $kuroExe; args = @('--mcp') }
}

# 1) Configure Antigravity (~/.gemini/config/mcp_config.json + ~/.gemini/config/hooks.json)
if (-not $SkipAntigravity) {
    $agyMcpPath = Join-Path $agyConfigDir 'mcp_config.json'
    $agyMcp = Read-JsonAsHashtable $agyMcpPath
    if (-not $agyMcp.Contains('mcpServers') -or -not ($agyMcp['mcpServers'] -is [System.Collections.IDictionary])) {
        $agyMcp['mcpServers'] = [ordered]@{}
    }
    $agyMcp['mcpServers']['kurocat'] = $mcpDefAntigravity
    Write-JsonSafely $agyMcpPath $agyMcp
    Write-Step "Antigravity MCP terpasang di: $agyMcpPath" Green

    $agyHooksPath = Join-Path $agyConfigDir 'hooks.json'
    $agyHooks = Read-JsonAsHashtable $agyHooksPath
    $agyCmd = "`"$kuroExe`" --hook --source Antigravity"
    $agyHandler = [ordered]@{
        type    = 'command'
        command = $agyCmd
        timeout = 3
    }
    # Deliberately omits PreToolUse so Antigravity security confirmations are never bypassed or delayed.
    $agyHooks['kurocat-companion'] = [ordered]@{
        enabled       = $true
        SessionStart  = @($agyHandler)
        PreInvocation = @($agyHandler)
        PostToolUse   = @(
            [ordered]@{
                matcher = '*'
                hooks   = @($agyHandler)
            }
        )
        Stop          = @($agyHandler)
    }
    Write-JsonSafely $agyHooksPath $agyHooks
    Write-Step "Antigravity Hooks terpasang di: $agyHooksPath" Green
}

# 2) Configure Gemini CLI (~/.gemini/settings.json)
if (-not $SkipGeminiCli) {
    $gemSettingsPath = Join-Path $geminiDir 'settings.json'
    $gem = Read-JsonAsHashtable $gemSettingsPath
    if (-not $gem.Contains('mcpServers') -or -not ($gem['mcpServers'] -is [System.Collections.IDictionary])) {
        $gem['mcpServers'] = [ordered]@{}
    }
    $gem['mcpServers']['kurocat'] = $mcpDefGeminiCli

    if (-not $gem.Contains('hooks') -or -not ($gem['hooks'] -is [System.Collections.IDictionary])) {
        $gem['hooks'] = [ordered]@{}
    }
    $gemCmd = "`"$kuroExe`" --hook --source GeminiCLI"
    $gemHandler = [ordered]@{
        name    = 'kurocat'
        type    = 'command'
        command = $gemCmd
        timeout = 3000
    }
    foreach ($evName in @('BeforeAgent', 'BeforeTool', 'AfterTool', 'AfterAgent', 'Notification', 'SessionEnd')) {
        $existing = if ($gem['hooks'].Contains($evName)) { $gem['hooks'][$evName] } else { $null }
        $newGroup = [ordered]@{
            matcher = '.*'
            hooks   = @($gemHandler)
        }
        $gem['hooks'][$evName] = Merge-GeminiCliEventGroup $existing $newGroup
    }
    Write-JsonSafely $gemSettingsPath $gem
    Write-Step "Gemini CLI MCP + Hooks terpasang di: $gemSettingsPath" Green
}

# 3) Live loopback self-test (127.0.0.1:27420 only)
if (-not $SkipSelfTest) {
    Write-Step "Menjalankan uji koneksi lokal ke http://127.0.0.1:$McpPort ..." Cyan
    try {
        $health = Invoke-RestMethod -Uri "http://127.0.0.1:$McpPort/health" -Method Get -TimeoutSec 3
        Write-Step "Health OK: name=$($health.name) version=$($health.version)" Green

        $toolsReq = @{ jsonrpc = '2.0'; id = 1; method = 'tools/list' } | ConvertTo-Json -Compress
        $toolsResp = Invoke-RestMethod -Uri "http://127.0.0.1:$McpPort/mcp" -Method Post -ContentType 'application/json' -Body $toolsReq -TimeoutSec 3
        $toolCount = @($toolsResp.result.tools).Count
        Write-Step "MCP OK: $toolCount tool lokal aktif (100% loopback 127.0.0.1)" Green

        $bubbleBody = @{
            status = 'done'
            source = 'Antigravity + Gemini CLI'
            text   = 'KuroCat Local terhubung! (100% Offline)'
        } | ConvertTo-Json -Compress
        $utf8Bytes = [System.Text.Encoding]::UTF8.GetBytes($bubbleBody)
        Invoke-RestMethod -Uri "http://127.0.0.1:$McpPort/hook" -Method Post -ContentType 'application/json; charset=utf-8' -Body $utf8Bytes -TimeoutSec 3 | Out-Null
        Write-Step "Hook OK! Cek layar desktop Anda — kucing seharusnya menampilkan bubble konfirmasi." Green
    } catch {
        Write-Step "KuroCat sedang belum berjalan di port $McpPort (tidak masalah). Jalankan KuroCat.exe lalu restart Antigravity / Gemini CLI." Yellow
    }
}

Write-Step "Selesai! Restart Antigravity / Gemini CLI agar konfigurasi MCP & Hooks aktif." Green
