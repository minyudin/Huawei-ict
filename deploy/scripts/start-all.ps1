# MyoGuard one-click local start (Windows PowerShell).
# Prerequisite: native MySQL (127.0.0.1:3307) and Redis (127.0.0.1:6379, password 123456) running.
# Usage:  powershell -ExecutionPolicy Bypass -File myoguard\deploy\scripts\start-all.ps1 [-NoFrontend] [-Train]
param([switch]$NoFrontend, [switch]$Train)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$logs = Join-Path $root 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$py = Join-Path $root 'backend-ai\.venv\Scripts\python.exe'

function Test-Port($port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Wait-Http($url, $seconds = 120) {
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) {
        try { Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 3 | Out-Null; return $true } catch { Start-Sleep 2 }
    }
    return $false
}

# Optional settings shared with docker compose: deploy\docker\.env (KEY=VALUE per line; not committed, see .env.example).
# Child processes inherit them: OBS_* / MYOGUARD_STORAGE_TYPE reach the Java backend, LLM_* the knowledge service.
$envFile = Join-Path $root 'deploy\docker\.env'
if (Test-Path $envFile) {
    foreach ($line in Get-Content $envFile) {
        if ($line -match '^\s*#' -or $line.Trim() -eq '') { continue }
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
            $val = $Matches[2].Trim()
            if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) { $val = $val.Substring(1, $val.Length - 2) }
            Set-Item -Path ('Env:' + $Matches[1]) -Value $val
        }
    }
    Write-Host 'loaded settings from deploy\docker\.env' -ForegroundColor DarkGray
}

Write-Host '== infrastructure ==' -ForegroundColor Cyan
if (-not (Test-Port 3307)) { Write-Warning 'MySQL 3307 not listening: run local_services\mysql\setup_mysql_dev.bat' }
if (-not (Test-Port 6379)) { Write-Warning 'Redis 6379 not listening: start D:\code\Redis-8.0.2-Windows-x64-msys2-with-Service\redis-server.exe redis.conf' }

if ($Train -or -not (Test-Path (Join-Path $root 'data\models\model_registry.json'))) {
    Write-Host '== training models (first run, ~70 min) ==' -ForegroundColor Cyan
    & $py (Join-Path $root 'backend-ai\scripts\train_all.py') *>&1 | Tee-Object (Join-Path $logs 'train.log')
}

Write-Host '== backend-ai :8000 ==' -ForegroundColor Cyan
if (-not (Test-Port 8000)) {
    Start-Process $py -ArgumentList 'main.py' -WorkingDirectory (Join-Path $root 'backend-ai') -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logs 'backend-ai.out.log') -RedirectStandardError (Join-Path $logs 'backend-ai.err.log')
}
Wait-Http 'http://127.0.0.1:8000/internal/v1/health' | Out-Null

Write-Host '== knowledge-service :8001 ==' -ForegroundColor Cyan
if (-not (Test-Port 8001)) {
    Start-Process $py -ArgumentList 'main.py' -WorkingDirectory (Join-Path $root 'knowledge-service') -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logs 'knowledge.out.log') -RedirectStandardError (Join-Path $logs 'knowledge.err.log')
}
Wait-Http 'http://127.0.0.1:8001/internal/v1/health' | Out-Null

Write-Host '== backend-java :8080 ==' -ForegroundColor Cyan
if (-not (Test-Port 8080)) {
    $jar = Get-ChildItem (Join-Path $root 'backend-java\target') -Filter '*.jar' -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch 'original' } | Select-Object -First 1
    if (-not $jar) {
        Push-Location (Join-Path $root 'backend-java'); mvn -q -DskipTests package; Pop-Location
        $jar = Get-ChildItem (Join-Path $root 'backend-java\target') -Filter '*.jar' | Where-Object { $_.Name -notmatch 'original' } | Select-Object -First 1
    }
    Start-Process java -ArgumentList '-jar', $jar.FullName, '--spring.profiles.active=local' -WorkingDirectory (Join-Path $root 'backend-java') -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logs 'backend-java.out.log') -RedirectStandardError (Join-Path $logs 'backend-java.err.log')
}
Wait-Http 'http://127.0.0.1:8080/api/v1/system/health' 180 | Out-Null

if (-not $NoFrontend) {
    Write-Host '== frontend :3000 ==' -ForegroundColor Cyan
    if (-not (Test-Port 3000)) {
        $fe = Join-Path $root 'frontend'
        if (-not (Test-Path (Join-Path $fe 'node_modules'))) { Push-Location $fe; npm install; Pop-Location }
        if (-not (Test-Path (Join-Path $fe '.next\BUILD_ID'))) { Push-Location $fe; npm run build; Pop-Location }
        Start-Process cmd.exe -ArgumentList '/c', 'npm run start' -WorkingDirectory $fe -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $logs 'frontend.out.log') -RedirectStandardError (Join-Path $logs 'frontend.err.log')
    }
    Wait-Http 'http://127.0.0.1:3000' 120 | Out-Null
}

Write-Host ''
try { (Invoke-RestMethod 'http://127.0.0.1:8080/api/v1/system/health').data | Format-List } catch { Write-Warning 'Java health check failed, see logs\backend-java.*.log' }
Write-Host 'MyoGuard: http://localhost:3000   (demo/demo123, researcher/research123, admin/admin123)' -ForegroundColor Green
