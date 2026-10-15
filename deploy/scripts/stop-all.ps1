# Stop MyoGuard application processes (leaves MySQL / Redis running).
foreach ($port in 3000, 8080, 8001, 8000) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object {
        $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue
        if ($p) { Write-Host "stopping $($p.ProcessName) ($($p.Id)) on :$port"; Stop-Process -Id $p.Id -Force }
    }
}
