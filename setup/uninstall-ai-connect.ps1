<#
.SYNOPSIS
    Cleanly removes KuroCat MCP & Hook entries from Antigravity and Gemini CLI configs.
.DESCRIPTION
    Preserves all other user MCP servers and hooks. Creates timestamped .bak backups first.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

function ConvertTo-OrderedMap($InputObj) {
    if ($null -eq $InputObj) { return $null }
    if ($InputObj -is [System.Collections.IDictionary]) {
        $map = [ordered]@{}
        foreach ($k in $InputObj.Keys) { $map[$k] = ConvertTo-OrderedMap $InputObj[$k] }
        return $map
    }
    if ($InputObj -is [System.Management.Automation.PSCustomObject]) {
        $map = [ordered]@{}
        foreach ($p in $InputObj.PSObject.Properties) { $map[$p.Name] = ConvertTo-OrderedMap $p.Value }
        return $map
    }
    if ($InputObj -is [System.Collections.IEnumerable] -and -not ($InputObj -is [string])) {
        $list = New-Object System.Collections.ArrayList
        foreach ($item in $InputObj) { [void]$list.Add((ConvertTo-OrderedMap $item)) }
        return ,$list.ToArray()
    }
    return $InputObj
}

function Save-WithBackup([string]$Path, $Data) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    Copy-Item -LiteralPath $Path -Destination "$Path.bak.$stamp" -Force
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, ($Data | ConvertTo-Json -Depth 16) + "`n", $utf8NoBom)
}

$homeDir = $env:USERPROFILE
$agyMcpPath = Join-Path $homeDir '.gemini\config\mcp_config.json'
$agyHooksPath = Join-Path $homeDir '.gemini\config\hooks.json'
$gemPath = Join-Path $homeDir '.gemini\settings.json'

if (Test-Path -LiteralPath $agyMcpPath) {
    $doc = ConvertTo-OrderedMap ((Get-Content -LiteralPath $agyMcpPath -Raw -Encoding UTF8) | ConvertFrom-Json)
    if ($doc -is [System.Collections.IDictionary] -and $doc.Contains('mcpServers') -and $doc['mcpServers'].Contains('kurocat')) {
        $doc['mcpServers'].Remove('kurocat')
        Save-WithBackup $agyMcpPath $doc
        Write-Host "[kurocat-local] Dihapus dari Antigravity MCP: $agyMcpPath" -ForegroundColor Green
    }
}

if (Test-Path -LiteralPath $agyHooksPath) {
    $doc = ConvertTo-OrderedMap ((Get-Content -LiteralPath $agyHooksPath -Raw -Encoding UTF8) | ConvertFrom-Json)
    if ($doc -is [System.Collections.IDictionary] -and $doc.Contains('kurocat-companion')) {
        $doc.Remove('kurocat-companion')
        Save-WithBackup $agyHooksPath $doc
        Write-Host "[kurocat-local] Dihapus dari Antigravity Hooks: $agyHooksPath" -ForegroundColor Green
    }
}

if (Test-Path -LiteralPath $gemPath) {
    $doc = ConvertTo-OrderedMap ((Get-Content -LiteralPath $gemPath -Raw -Encoding UTF8) | ConvertFrom-Json)
    $changed = $false
    if ($doc -is [System.Collections.IDictionary] -and $doc.Contains('mcpServers') -and $doc['mcpServers'].Contains('kurocat')) {
        $doc['mcpServers'].Remove('kurocat')
        $changed = $true
    }
    if ($doc -is [System.Collections.IDictionary] -and $doc.Contains('hooks')) {
        foreach ($evName in @($doc['hooks'].Keys)) {
            $kept = New-Object System.Collections.ArrayList
            foreach ($grp in @($doc['hooks'][$evName])) {
                if ($grp -is [System.Collections.IDictionary] -and $grp.Contains('hooks')) {
                    $fh = @()
                    foreach ($h in @($grp['hooks'])) {
                        $cmd = if ($h -is [System.Collections.IDictionary] -and $h.Contains('command')) { [string]$h['command'] } else { '' }
                        $nm = if ($h -is [System.Collections.IDictionary] -and $h.Contains('name')) { [string]$h['name'] } else { '' }
                        if ($cmd -notmatch '(?i)kurocat(\.exe)?.*--hook' -and $nm -ne 'kurocat') {
                            $fh += ,$h
                        } else {
                            $changed = $true
                        }
                    }
                    if ($fh.Count -gt 0) {
                        $grp['hooks'] = $fh
                        [void]$kept.Add($grp)
                    }
                } else {
                    [void]$kept.Add($grp)
                }
            }
            if ($kept.Count -gt 0) {
                $doc['hooks'][$evName] = ,$kept.ToArray()
            } else {
                $doc['hooks'].Remove($evName)
            }
        }
    }
    if ($changed) {
        Save-WithBackup $gemPath $doc
        Write-Host "[kurocat-local] Dihapus dari Gemini CLI: $gemPath" -ForegroundColor Green
    }
}

Write-Host "[kurocat-local] Pembersihan selesai." -ForegroundColor Cyan
