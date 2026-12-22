# OS-level read-only lock for existing test files on Windows.
# Usage:
#   powershell -File scripts/test-lock.ps1 lock [dir]
#   powershell -File scripts/test-lock.ps1 unlock [dir]
#   powershell -File scripts/test-lock.ps1 status [dir]
#
# Equivalent attrib commands:
#   attrib +R /S /D tests\*
#   attrib -R /S /D tests\*

param(
    [Parameter(Position = 0)]
    [ValidateSet("lock", "unlock", "status", "help")]
    [string]$Command = "help",

    [Parameter(Position = 1)]
    [string]$Dir = ""
)

function Show-Usage {
    Write-Output @"
Usage: scripts/test-lock.ps1 <lock|unlock|status> [dir]

Make existing test files read-only so agents cannot edit them to force a
failing test green. Defaults to .\tests when that directory exists.

Windows attrib equivalents:
  lock:   attrib +R /S /D tests\*
  unlock: attrib -R /S /D tests\*
"@
}

if ($Command -eq "help") {
    Show-Usage
    exit 0
}

if ([string]::IsNullOrWhiteSpace($Dir)) {
    if (Test-Path -LiteralPath "tests" -PathType Container) {
        $Dir = "tests"
    } else {
        Write-Error "no directory given and .\tests does not exist"
        exit 1
    }
}

if (-not (Test-Path -LiteralPath $Dir -PathType Container)) {
    Write-Error "directory not found: $Dir"
    exit 1
}

$full = (Resolve-Path -LiteralPath $Dir).Path

switch ($Command) {
    "lock" {
        Get-ChildItem -LiteralPath $full -Recurse -Force | ForEach-Object {
            $_.Attributes = $_.Attributes -bor [System.IO.FileAttributes]::ReadOnly
        }
        $item = Get-Item -LiteralPath $full -Force
        $item.Attributes = $item.Attributes -bor [System.IO.FileAttributes]::ReadOnly
        attrib +R /S /D "$full\*"
        Write-Output "locked: $Dir (read-only / attrib +R)"
    }
    "unlock" {
        attrib -R /S /D "$full\*"
        Get-ChildItem -LiteralPath $full -Recurse -Force | ForEach-Object {
            $_.Attributes = $_.Attributes -band (-bnot [System.IO.FileAttributes]::ReadOnly)
        }
        $item = Get-Item -LiteralPath $full -Force
        $item.Attributes = $item.Attributes -band (-bnot [System.IO.FileAttributes]::ReadOnly)
        Write-Output "unlocked: $Dir (attrib -R)"
    }
    "status" {
        $files = @(Get-ChildItem -LiteralPath $full -Recurse -Force -File)
        $locked = @($files | Where-Object { $_.IsReadOnly }).Count
        $unlocked = $files.Count - $locked
        if ($files.Count -eq 0) {
            Write-Output "status: unlocked ($Dir; no files)"
        } elseif ($locked -eq $files.Count) {
            Write-Output "status: locked ($Dir)"
        } elseif ($unlocked -eq $files.Count) {
            Write-Output "status: unlocked ($Dir)"
        } else {
            Write-Output "status: mixed ($Dir; locked=$locked unlocked=$unlocked)"
        }
    }
}
