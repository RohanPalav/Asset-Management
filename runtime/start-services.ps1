# Starts the Asset stack's Java services on the host (JDK 17). Docker (postgres+kafka) must already be up.
param([string[]]$Only)
$root = 'D:\SAAVI\Asset Management'
$java = 'C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot\bin\java.exe'
$logs = "$root\logs"; New-Item -ItemType Directory -Force $logs | Out-Null
$pgUrl = 'jdbc:postgresql://localhost:5433/upyog_asset'
$kafka = 'localhost:9093'
$mdmsHost = 'http://localhost:8094/'; $mdmsPath = 'egov-mdms-service/v1/_search'
# ASSET masters are served by the real mdms-v2 (set $env:ASSET_MDMS='v1' to fall back to the file-based service)
if($env:ASSET_MDMS -eq 'v1'){ $mdmsAssetHost=$mdmsHost; $mdmsAssetPath=$mdmsPath } else { $mdmsAssetHost='http://localhost:8288/'; $mdmsAssetPath='mdms-v2/v1/_search' }
$persisterCfg = (@('asset-persister','asset-disposal','asset-maintenance','asset-calculator','egov-workflow-v2-persister','hrms-employee-persister','mdms-persister') | % { "file:///D:/SAAVI/Asset Management/runtime/config/persister/$_.yml" }) -join ','

$common = @("--spring.datasource.url=$pgUrl","--spring.datasource.username=postgres","--spring.datasource.password=postgres",
  "--kafka.config.bootstrap_server_config=$kafka","--spring.kafka.bootstrap-servers=$kafka")

$redis = @("--spring.redis.host=localhost","--spring.redis.port=6379","--spring.data.redis.host=localhost","--spring.data.redis.port=6379")
$svc = [ordered]@{
 'mdms'     = @{ jar="$root\upyog-src\core-services\egov-mdms-service\target\egov-mdms-service-test-2.9.0-SNAPSHOT.jar"; heap='256m'; port=8094; health='http://localhost:8094/egov-mdms-service/health'
              args=@("--egov.mdms.conf.path=$root\runtime\mdms-data","--masters.config.url=file:///D:/SAAVI/Asset Management/runtime/config/mdms/master-config.json") }
 'persister'= @{ jar="$root\upyog-src\core-services\egov-persister\target\egov-persister-2.9.0-SNAPSHOT.jar"; heap='384m'; port=8082; health='http://localhost:8082/common-persist/health'
              args=$common + @("--egov.persist.yml.repo.path=$persisterCfg") }
 'idgen'    = @{ jar="$root\upyog-src\core-services\egov-idgen\target\egov-idgen-2.9.0-SNAPSHOT.jar"; heap='256m'; port=8088; health='http://localhost:8088/health'
              args=$common + @("--spring.flyway.enabled=false","--mdms.service.host=$mdmsHost","--mdms.service.search.uri=$mdmsPath") }
 'workflow' = @{ jar="$root\upyog-src\core-services\egov-workflow-v2\target\egov-workflow-v2-2.9.0-SNAPSHOT.jar"; heap='384m'; port=8280; health='http://localhost:8280/health'
              args=$common + @("--egov.mdms.host=$mdmsHost","--egov.mdms.search.endpoint=/$mdmsPath","--egov.statelevel.tenantid=pg","--egov.user.host=http://localhost:8081/") }
 'asset'    = @{ jar=$(if($env:ASSET_ORIGINAL){"$root\upyog-src\municipal-services\asset-services\target\asset-services-2.0.0.jar"}else{"$root\runtime\plugins\asset-services-patched\target\asset-services-2.0.0.jar"}); loaderPath="$root\runtime\plugins\asset-epoch-fix\target\asset-epoch-fix-1.0.jar"; heap='512m'; port=8098; health='http://localhost:8098/asset-services/v3/api-docs'
              args=$common + @("--spring.flyway.url=$pgUrl","--egov.mdms.host=$mdmsAssetHost","--egov.mdms.search.endpoint=$mdmsAssetPath","--egov.idgen.host=http://localhost:8088/","--workflow.context.path=http://localhost:8280/","--asset.calculator.service.host=http://localhost:8077") }
 'calculator'=@{ jar=$(if($env:CALC_ORIGINAL){"$root\upyog-src\municipal-services\asset-calculator\target\asset-calculator-2.0.0.jar"}else{"$root\runtime\plugins\asset-calculator-patched\target\asset-calculator-2.0.0.jar"}); heap='384m'; port=8077; health='http://localhost:8077/asset-calculator/v3/api-docs'
              args=$common + @("--spring.flyway.url=$pgUrl","--egov.mdms.host=$mdmsAssetHost","--egov.mdms.search.endpoint=$mdmsAssetPath","--egov.asset.host=http://localhost:8098/","--egov.asset.context.path=asset-services/v1/") + $(if($env:CALC_CRON){@("--scheduler.cron=$env:CALC_CRON")}else{@()}) }
 'enc'      = @{ jar="$root\upyog-src\core-services\egov-enc-service\target\egov-enc-service-2.9.0-SNAPSHOT.jar"; heap='256m'; port=1234; health='http://localhost:1234/egov-enc-service/health'
              args=$common + @("--spring.flyway.enabled=false","--egov.mdms.host=$mdmsHost","--egov.mdms.search.endpoint=$mdmsPath","--egov.state.level.tenant.id=pg") }
 'accesscontrol' = @{ jar="$root\upyog-src\core-services\egov-accesscontrol\target\egov-accesscontrol-2.9.0-SNAPSHOT.jar"; heap='256m'; port=8091; health='http://localhost:8091/access/health'
              args=$common + @("--spring.flyway.enabled=false","--egov.mdms.host=$mdmsHost","--egov.mdms.path=$mdmsPath") }
 'localization' = @{ jar="$root\upyog-src\core-services\egov-localization\target\egov-localization-2.9.0-SNAPSHOT.jar"; heap='256m'; port=8087; health='http://localhost:8087/localization/health'
              args=$common + @("--spring.flyway.enabled=false") + $redis }
 'filestore'= @{ jar="$root\upyog-src\core-services\egov-filestore\target\egov-filestore-2.9.0-SNAPSHOT.jar"; heap='256m'; port=8083; health='http://localhost:8083/filestore/health'
              args=$common + @("--spring.flyway.enabled=false","--minio.url=http://localhost:9002","--isS3Enabled=true","--aws.key=minioadmin","--aws.secretkey=minioadmin","--fixed.bucketname=egov-rainmaker-1") }
 'hrms'     = @{ jar="$root\upyog-src\business-services\egov-hrms\target\egov-hrms-2.0.0.jar"; heap='384m'; port=8099; health='http://localhost:8099/egov-hrms/health'
              args=$common + @("--spring.flyway.enabled=false","--spring.kafka.bootstrap.servers=localhost:9093","--egov.mdms.host=$mdmsHost","--egov.mdms.search.endpoint=$mdmsPath","--egov.user.host=http://localhost:8081/","--egov.idgen.host=http://localhost:8088/","--egov.filestore.host=http://localhost:8083/","--egov.localization.host=http://localhost:8087","--parent.level.tenant.id=pg","--state.level.tenant.id=pg") }
 'report'   = @{ jar="$root\upyog-src\core-services\report\target\report-2.9.0-SNAPSHOT.jar"; heap='384m'; port=8093; health='http://localhost:8093/report/health'
              args=$common + @("--spring.flyway.enabled=false","--report.locationsfile.path=file:///D:/SAAVI/Asset Management/runtime/config/report/reportFileLocations.txt","--egov.mdms.host=$mdmsHost","--egov.mdms.search.endpoint=$mdmsPath","--state.level.tenant.id=pg","--egov.enc.host=http://localhost:1234/","--egov.enc.encrypt.endpoint=egov-enc-service/crypto/v1/_encrypt","--egov.enc.decrypt.endpoint=egov-enc-service/crypto/v1/_decrypt") }
 'inbox'    = @{ jar="$root\upyog-src\municipal-services\inbox\target\inbox-2.9.0-SNAPSHOT.jar"; heap='384m'; port=8097; health='http://localhost:8097/inbox/health'
              args=$common + @("--spring.config.additional-location=file:///D:/SAAVI/Asset Management/runtime/config/inbox/inbox-local.properties") }
 'searcher' = @{ jar="$root\upyog-src\core-services\egov-searcher\target\egov-searcher-2.9.0-SNAPSHOT.jar"; heap='256m'; port=8095; health='http://localhost:8095/egov-searcher/health'
              args=$common + @("--spring.flyway.enabled=false","--search.yaml.path=file:///D:/SAAVI/Asset Management/runtime/config/searcher/inboxassetsearch.yaml","--egov.mdms.host=$mdmsHost","--egov.mdms.search.endpoint=$mdmsPath","--egov.user.contextpath=http://localhost:8081/","--state.level.tenant.id=pg") }
 'mdms-v2'  = @{ jar="$root\upyog-src\core-services\mdms-v2\target\mdms-v2-2.9.0-SNAPSHOT.jar"; heap='320m'; port=8288; health='http://localhost:8288/mdms-v2/health'
              args=$common + @("--spring.flyway.enabled=false","--workflow.host=http://localhost:8280") }
 'location' = @{ jar="$root\upyog-src\core-services\egov-location\target\egov-location-2.9.0-SNAPSHOT.jar"; heap='256m'; port=8085; health='http://localhost:8085/egov-location/health'
              args=$common + @("--server.port=8085","--spring.flyway.enabled=false","--egov.services.egov_mdms.hostname=$mdmsHost","--egov.services.egov_mdms.searchpath=$mdmsPath") }
 'user'     = @{ jar="$root\upyog-src\core-services\egov-user\target\egov-user-2.9.1-SNAPSHOT.jar"; heap='384m'; port=8081; health='http://localhost:8081/user/health'
              args=$common + $redis + @("--flyway.enabled=false","--spring.flyway.enabled=false","--egov.enc.host=http://localhost:1234/","--mdms.host=$mdmsHost","--mdms.path=$mdmsPath","--egov.mdms.host=$mdmsHost","--egov.mdms.search.endpoint=$mdmsPath","--egov.services.accesscontrol.host=http://localhost:8091/","--egov.filestore.host=http://localhost:8083/","--egov.localization.host=http://localhost:8087","--egov.user.host=http://localhost:8081/","--state.level.tenant.id=pg") }
}
foreach($name in $svc.Keys){
  if($Only -and $Only -notcontains $name){ continue }
  $s = $svc[$name]; $s.args = @($s.args | ? { $_ -notlike '--server.port=*' }) + @("--server.port=$($s.port)")
  if(Get-NetTCPConnection -State Listen -LocalPort $s.port -ErrorAction SilentlyContinue){ "$name already listening on $($s.port) - skipped"; continue }
  $launch = if($s.loaderPath){ "-Dloader.path=`"$($s.loaderPath)`" -cp `"$($s.jar)`" org.springframework.boot.loader.launch.PropertiesLauncher" } else { "-jar `"$($s.jar)`"" }
  $a = "-Xmx$($s.heap) -Duser.timezone=Asia/Kolkata $launch " + (($s.args | % { "`"$_`"" }) -join ' ')
  $p = Start-Process -FilePath $java -ArgumentList $a -RedirectStandardOutput "$logs\$name.out.log" -RedirectStandardError "$logs\$name.err.log" -WorkingDirectory $logs -PassThru -WindowStyle Hidden
  $p.Id | Out-File "$logs\$name.pid"; "$name started pid $($p.Id) port $($s.port)"; if($name -eq 'mdms'){ $w=0; while(-not (Get-NetTCPConnection -State Listen -LocalPort 8094 -ErrorAction SilentlyContinue) -and $w -lt 120){ Start-Sleep 3; $w+=3 } }
}





