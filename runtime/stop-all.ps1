# Stops only what this project started (by recorded PID / its own ports), then the docker project. Data volumes are kept.
$root='D:\SAAVI\Asset Management'; $l="$root\logs"
foreach($f in Get-ChildItem "$l\*.pid" -EA SilentlyContinue){ $id=[int](Get-Content $f); Stop-Process -Id $id -Force -EA SilentlyContinue; Remove-Item $f }
foreach($port in 3001,8100){ Get-NetTCPConnection -State Listen -LocalPort $port -EA SilentlyContinue | % { Stop-Process -Id $_.OwningProcess -Force -EA SilentlyContinue } }
Set-Location "$root\runtime"; docker compose stop
"Stopped."
