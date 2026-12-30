# Launch ralph-loop from PowerShell/cmd so AGENT_CMD is not already in bash.
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$loop = Join-Path $repo "skills/engineering/harness/scripts/ralph-loop.mjs"
$temp = Join-Path ([System.IO.Path]::GetTempPath()) ("harness-cmd-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path (Join-Path $temp "docs/specs") | Out-Null

Push-Location $temp
try {
  git init | Out-Null
  git config user.name "Cmd Test"
  git config user.email "cmd-test@example.com"
  git config commit.gpgsign false
  @'
[
  {
    "id": "F1",
    "description": "Feature F1",
    "steps": ["Verify F1"],
    "passes": false
  }
]
'@ | Set-Content -Encoding utf8 "docs/specs/demo.features.json"
  "# State" | Set-Content -Encoding utf8 "docs/specs/demo.state.md"
  git add docs/specs/demo.features.json docs/specs/demo.state.md
  git commit -m "initial" | Out-Null

  $env:TASK = "demo"
  $env:TARGET_DIR = $temp
  $env:MAX_LOOPS = "1"
  $env:MAX_STUCK = "1"
  $env:AGENT_CMD = 'test -n "$HARNESS_PROMPT" && printf "%s" "$(printf cmd-bash-ok)" > prompt-ok.txt && git add prompt-ok.txt && git commit -m "prompt"'

  node $loop
  $status = $LASTEXITCODE
  if ($status -ne 3) {
    throw "expected ralph-loop exit 3, got $status"
  }
  $recorded = Get-Content -Raw "prompt-ok.txt"
  if ($recorded -notmatch "cmd-bash-ok") {
    throw "bash expansion did not run: $recorded"
  }
  Write-Output "OK: PowerShell-launched ralph-loop used bash"
}
finally {
  Pop-Location
  Remove-Item -Recurse -Force $temp
}
