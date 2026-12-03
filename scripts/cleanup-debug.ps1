# Preview: powershell -NoProfile -File scripts\cleanup-debug.ps1
# Delete:  powershell -NoProfile -File scripts\cleanup-debug.ps1 -Apply
# Pin a reusable save: add -KeepName '.debug-scene-example'
[CmdletBinding()]
param(
    [switch]$Apply,
    [string[]]$KeepName = @()
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\')
$nestedProfiles = @(
    '.debug-settings-layout\profile',
    '.debug-settings-layout\profile2',
    '.debug-weapon-library-layout\profile'
)

function Assert-CleanupTarget([string]$Path) {
    $resolved = (Resolve-Path -LiteralPath $Path -ErrorAction Stop).Path
    if (-not $resolved.StartsWith($workspace + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw ('Target is outside this workspace: ' + $resolved)
    }
    $relative = $resolved.Substring($workspace.Length + 1)
    $allowed = ($relative -cmatch '^\.debug-scene-[a-z0-9-]+$') -or
        ($relative -cmatch '^\.debug-build-npm-lock-[a-z0-9-]+$') -or
        ($nestedProfiles -contains $relative)
    if (-not $allowed) { throw ('Target is outside the cleanup allowlist: ' + $relative) }
    $ancestor = $resolved
    while ($ancestor -ne $workspace) {
        $item = Get-Item -LiteralPath $ancestor -Force -ErrorAction Stop
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw ('Refusing a link or junction: ' + $ancestor)
        }
        $ancestor = Split-Path -Parent $ancestor
    }
    return $resolved
}

function Get-TreeUsage([string]$Path) {
    # Walk one directory at a time so links are rejected before traversal.
    $pending = [Collections.Generic.Stack[string]]::new()
    $pending.Push($Path)
    [long]$bytes = 0
    [long]$files = 0
    while ($pending.Count -gt 0) {
        $directory = $pending.Pop()
        foreach ($entry in Get-ChildItem -LiteralPath $directory -Force -ErrorAction Stop) {
            if (($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
                throw ('Refusing a tree containing a link or junction: ' + $entry.FullName)
            }
            if ($entry.PSIsContainer) { $pending.Push($entry.FullName) }
            else { $bytes += $entry.Length; $files += 1 }
        }
    }
    return [pscustomobject]@{ Bytes = $bytes; Files = $files }
}

function Get-UsingProcesses([string]$Path) {
    $name = Split-Path -Leaf $Path
    # Failure to inspect processes aborts this target; it never implies unused.
    $processes = @(Get-CimInstance Win32_Process -ErrorAction Stop)
    return @($processes | Where-Object {
        if (-not $_.CommandLine) { return $false }
        $command = $_.CommandLine.Replace('/', '\')
        $fullMatch = $command.IndexOf($Path, [StringComparison]::OrdinalIgnoreCase) -ge 0
        $nameMatch = $name.StartsWith('.debug-', [StringComparison]::OrdinalIgnoreCase) -and
            $command.IndexOf($name, [StringComparison]::OrdinalIgnoreCase) -ge 0
        $fullMatch -or $nameMatch
    })
}

# A script copied outside the repository must not become a generic directory cleaner.
$tracked = @(& git -C $workspace ls-files -- '.debug-*')
if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect tracked files; cleanup has been cancelled.' }

$candidates = @(Get-ChildItem -LiteralPath $workspace -Directory -Force | Where-Object {
    $_.Name -cmatch '^\.debug-scene-[a-z0-9-]+$' -or
    $_.Name -cmatch '^\.debug-build-npm-lock-[a-z0-9-]+$'
})
foreach ($relative in $nestedProfiles) {
    $path = Join-Path $workspace $relative
    if (Test-Path -LiteralPath $path -PathType Container) {
        $candidates += Get-Item -LiteralPath $path -Force
    }
}

$results = [Collections.Generic.List[object]]::new()
foreach ($candidate in ($candidates | Sort-Object FullName)) {
    $row = [pscustomobject]@{
        Path = $candidate.FullName
        RelativePath = $candidate.FullName.Substring($workspace.Length + 1)
        Status = 'pending'
        Bytes = [long]0
        Files = [long]0
        Reason = ''
    }
    try {
        $resolved = Assert-CleanupTarget $candidate.FullName
        $gitPath = $row.RelativePath.Replace('\', '/')
        $trackedChildren = @($tracked | Where-Object { $_ -eq $gitPath -or $_.StartsWith($gitPath + '/', [StringComparison]::OrdinalIgnoreCase) })
        if ($trackedChildren.Count -gt 0) {
            $row.Status = 'kept'; $row.Reason = 'contains Git-tracked files'
        } elseif ($KeepName -contains $candidate.Name) {
            $row.Status = 'kept'; $row.Reason = 'explicitly pinned by -KeepName'
        } else {
            $using = @(Get-UsingProcesses $resolved)
            if ($using.Count -gt 0) {
                $row.Status = 'kept'; $row.Reason = 'active process IDs: ' + ($using.ProcessId -join ', ')
            } else {
                $usage = Get-TreeUsage $resolved
                $row.Bytes = $usage.Bytes; $row.Files = $usage.Files
                if (-not $Apply) { $row.Status = 'preview' }
                else {
                    # Recheck the exact absolute path and live users immediately before removal.
                    $resolvedAgain = Assert-CleanupTarget $resolved
                    if ($resolvedAgain -ne $resolved) { throw 'Resolved target changed during inspection.' }
                    $using = @(Get-UsingProcesses $resolved)
                    if ($using.Count -gt 0) {
                        $row.Status = 'kept'; $row.Reason = 'became active before deletion'
                    } else {
                        $null = Get-TreeUsage $resolved
                        Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction Stop
                        if (Test-Path -LiteralPath $resolved) { throw 'Target still exists after cleanup.' }
                        $row.Status = 'removed'
                    }
                }
            }
        }
    } catch {
        $row.Status = 'failed'; $row.Reason = $_.Exception.Message
    }
    $results.Add($row)
    Write-Host ('{0,-8} {1,8:N1} MiB  {2}  {3}' -f $row.Status, ($row.Bytes / 1MB), $row.RelativePath, $row.Reason)
}

$eligible = @($results | Where-Object { $_.Status -in @('preview', 'removed') })
[long]$totalBytes = 0
foreach ($entry in $eligible) { $totalBytes += $entry.Bytes }
$failed = @($results | Where-Object { $_.Status -eq 'failed' })
$kept = @($results | Where-Object { $_.Status -eq 'kept' })
$mode = if ($Apply) { 'APPLIED' } else { 'PREVIEW: no files deleted; add -Apply to delete' }
Write-Host ('{0}; {1} directories; {2:N3} GiB; {3} kept; {4} failed.' -f $mode, $eligible.Count, ($totalBytes / 1GB), $kept.Count, $failed.Count)

if ($Apply) {
    $reportDirectory = Join-Path $workspace 'docs\execution\evidence\debug-cleanup'
    $null = New-Item -ItemType Directory -Path $reportDirectory -Force
    $reportPath = Join-Path $reportDirectory ((Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss-fff') + '.json')
    $report = [pscustomobject]@{
        Timestamp = (Get-Date).ToUniversalTime().ToString('o')
        Workspace = $workspace
        BytesRemoved = $totalBytes
        DirectoriesRemoved = $eligible.Count
        KeptNames = $KeepName
        Results = @($results.ToArray())
    }
    [IO.File]::WriteAllText($reportPath, ($report | ConvertTo-Json -Depth 6), [Text.UTF8Encoding]::new($false))
    Write-Host ('Report: ' + $reportPath)
}
if ($failed.Count -gt 0) { exit 1 }
