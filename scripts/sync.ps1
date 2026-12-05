$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$cache=Join-Path $root '.sync'
New-Item -ItemType Directory -Force $cache | Out-Null
$lockPath=Join-Path $cache 'sync.lock'
try { $lock=[IO.File]::Open($lockPath,'OpenOrCreate','ReadWrite','None') } catch { exit }
$env:GIT_TERMINAL_PROMPT='0'
$env:GCM_INTERACTIVE='Never'
try {
 while ($true) {
   foreach ($name in 'backend','deploy') {
     $repo=Join-Path $cache "$name.git"
     if (!(Test-Path -LiteralPath $repo)) {git init --bare $repo | Out-Null}
     git -C $repo fetch --prune "https://github.com/cvn-yookassa/$name.git" '+refs/heads/*:refs/remotes/origin/*' 2>&1 | Out-File (Join-Path $cache "$name.log")
   }
   Start-Sleep -Seconds 120
 }
} finally {$lock.Dispose()}