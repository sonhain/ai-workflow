# Install skills from this repository into a target project or user directory.
# Works on Windows PowerShell 5.1+ and PowerShell 7+.

[CmdletBinding()]
param(
	[string]$Target = (Get-Location).Path,
	[ValidateSet("cursor", "claude", "agents", "all")]
	[string]$Dest = "all",
	[switch]$Global,
	[string]$Skills = "",
	[switch]$Link,
	[switch]$List,
	[switch]$Help
)

$ErrorActionPreference = "Stop"
$Repo = Split-Path -Parent $PSScriptRoot

function Show-Usage {
	@"
Usage: scripts/install.ps1 [options]

  -Target DIR     Project root to install into (default: current directory)
  -Dest NAME      cursor | claude | agents | all (default: all)
  -Global         Install into the user home skill directories
  -Skills LIST    Comma-separated skill names (default: all promoted skills)
  -Link           Create junctions/symlinks instead of copying when possible
  -List           Print available skill names and exit
  -Help           Show this help

Examples:
  .\scripts\install.ps1 -Target C:\src\project -Dest cursor
  .\scripts\install.ps1 -Global -Dest claude -Skills grill-with-docs,implement
"@
}

if ($Help) {
	Show-Usage
	exit 0
}

function Get-SkillDirs {
	Get-ChildItem -Path (Join-Path $Repo "skills") -Recurse -Filter "SKILL.md" |
		ForEach-Object { $_.Directory }
}

$skillDirs = @(Get-SkillDirs | Sort-Object FullName)
if ($List) {
	$skillDirs | ForEach-Object { $_.Name }
	exit 0
}

$selected = @()
if ($Skills.Trim().Length -gt 0) {
	$selected = $Skills.Split(",") | ForEach-Object { $_.Trim() } | Where-Object { $_ }
}

function Test-Wanted([string]$Name) {
	if ($selected.Count -eq 0) { return $true }
	return $selected -contains $Name
}

$destDirs = @()
if ($Global) {
	$homeDir = $HOME
	switch ($Dest) {
		"cursor" { $destDirs += (Join-Path $homeDir ".cursor\skills") }
		"claude" { $destDirs += (Join-Path $homeDir ".claude\skills") }
		"agents" { $destDirs += (Join-Path $homeDir ".agents\skills") }
		"all" {
			$destDirs += (Join-Path $homeDir ".cursor\skills")
			$destDirs += (Join-Path $homeDir ".claude\skills")
			$destDirs += (Join-Path $homeDir ".agents\skills")
		}
	}
} else {
	$Target = (Resolve-Path $Target).Path
	switch ($Dest) {
		"cursor" { $destDirs += (Join-Path $Target ".cursor\skills") }
		"claude" { $destDirs += (Join-Path $Target ".claude\skills") }
		"agents" { $destDirs += (Join-Path $Target ".agents\skills") }
		"all" {
			$destDirs += (Join-Path $Target ".cursor\skills")
			$destDirs += (Join-Path $Target ".claude\skills")
			$destDirs += (Join-Path $Target ".agents\skills")
		}
	}
}

$installed = 0
foreach ($skillDir in $skillDirs) {
	$name = $skillDir.Name
	if (-not (Test-Wanted $name)) { continue }

	foreach ($destRoot in $destDirs) {
		New-Item -ItemType Directory -Force -Path $destRoot | Out-Null
		$targetPath = Join-Path $destRoot $name
		if (Test-Path $targetPath) {
			Remove-Item -Recurse -Force $targetPath
		}

		$linked = $false
		if ($Link) {
			try {
				New-Item -ItemType Junction -Path $targetPath -Target $skillDir.FullName | Out-Null
				Write-Output "linked $name -> $($skillDir.FullName) ($destRoot)"
				$linked = $true
			} catch {
				$linked = $false
			}
		}

		if (-not $linked) {
			Copy-Item -Path $skillDir.FullName -Destination $targetPath -Recurse -Force
			Write-Output "copied $name -> $targetPath"
		}
	}
	$installed++
}

if ($installed -eq 0) {
	Write-Error "No matching skills installed."
	exit 1
}

Write-Output "Installed $installed skill(s)."
