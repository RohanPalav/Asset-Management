# Starts the whole Asset stack in dependency order. Run from any folder. Pet stack must stay stopped (RAM).
$root='D:\SAAVI\Asset Management'; $rt="$root\runtime"; $l="$root\logs"
# Pet Registration containers use the same ports; Docker can restart them on its own. Refuse to start while they run.
$pet=@(docker ps --filter name=upyog-pet --format '{{.Names}}')
if($pet.Count){ Write-Warning "$($pet.Count) Pet Registration containers are running and would block Asset ports. Stop them first:  docker stop `$(docker ps -q --filter name=upyog-pet)"; return }
Set-Location $rt; docker compose up -d
Start-Sleep 15
& "$rt\start-services.ps1" -Only mdms,persister,idgen,enc,accesscontrol,localization,filestore,location,user,report,searcher,mdms-v2 | Out-Null
& "$rt\start-services.ps1" -Only workflow,asset,calculator | Out-Null
# hrms and inbox look up a user while booting and exit if egov-user is not listening yet, so wait for it first
$w=0; while(-not (Get-NetTCPConnection -State Listen -LocalPort 8081 -ErrorAction SilentlyContinue) -and $w -lt 300){ Start-Sleep 5; $w+=5 }
if($w -ge 300){ Write-Warning 'egov-user not listening after 5 min (see logs\user.out.log); hrms and inbox will likely fail' }
& "$rt\start-services.ps1" -Only hrms,inbox | Out-Null
# gateway stand-in (with access-control check) and the original UPYOG UI on 3001
$env:GW_RBAC='1'
$g=Start-Process node -ArgumentList "`"$rt\gateway\gateway.js`"" -WorkingDirectory $l -RedirectStandardOutput "$l\gateway.out.log" -RedirectStandardError "$l\gateway.err.log" -PassThru -WindowStyle Hidden; $g.Id | Set-Content "$l\gateway.pid"; Remove-Item Env:GW_RBAC
$w="$root\upyog-src\frontend\upyog-ui\web"; $env:REACT_APP_PROXY_API='http://localhost:8100'; $env:NODE_OPTIONS='--max-old-space-size=3072'
$env:NODE_OPTIONS='--max-old-space-size=3072'; $u=Start-Process cmd.exe -ArgumentList '/c','node_modules\.bin\vite.cmd --config vite.config.local.mjs' -WorkingDirectory $w -RedirectStandardOutput "$l\ui.out.log" -RedirectStandardError "$l\ui.err.log" -PassThru -WindowStyle Hidden; $u.Id | Set-Content "$l\ui.pid"
Remove-Item Env:REACT_APP_PROXY_API,Env:NODE_OPTIONS
"Started. Wait ~2 min for JVMs, then open http://127.0.0.1:3001/upyog-ui/employee/user/login  (city Vasai, user ASSETADMIN)"
