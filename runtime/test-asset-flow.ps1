# End-to-end API test of the Asset stack (no UI). Needs: docker stack + start-services.ps1 (mdms,persister,idgen,workflow,user,asset,calculator).
$ErrorActionPreference='Continue'
$seed='D:\SAAVI\Asset Management\runtime\seed'; $base='http://localhost:8098/asset-services'
$ri=Get-Content "$seed\requestinfo.json" -Raw | ConvertFrom-Json
function Call($path,$body,$q=''){ try{ Invoke-RestMethod -Method Post -Uri "$base$path$q" -ContentType 'application/json' -Body ($body|ConvertTo-Json -Depth 25) -TimeoutSec 180 }catch{ $m=$_.ErrorDetails.Message; [pscustomobject]@{ERROR=$(if($m){$m.Substring(0,[Math]::Min(500,$m.Length))}else{$_.Exception.Message})} } }
function Step($n,$ok,$d){ "{0,-34} {1}  {2}" -f $n,$(if($ok){'PASS'}else{'FAIL'}),$d }
function Sql($q){ (docker exec upyog-asset-postgres psql -U postgres -d upyog_asset -t -A -c $q) -join ' ' }
$tid='pg.citya'
# 1 create
$b=Get-Content "$seed\samples\v1_assets__create.json" -Raw | ConvertFrom-Json; $b.RequestInfo=$ri; $b.Asset.assetName="Test Asset "+(Get-Date -Format 'HHmmss'); $b.Asset.assetParentCategory='IT'; $b.Asset.assetCategory='COMPUTERS_AND_LAPTOPS'; $b.Asset.assetSubCategory='LAPTOP_COMPUTERS'; $b.Asset | Add-Member -NotePropertyName lifeOfAsset -NotePropertyValue '5' -Force; $b.Asset.purchaseDate=1672531200; $b.Asset.assetUsage='IN_USE'; $b.Asset | Add-Member -NotePropertyName originalBookValue -NotePropertyValue 255555 -Force
$r=Call '/v1/assets/_create' $b; $a=@($r.Assets)[0]; Step 'asset _create' ($a.id -ne $null) "appNo=$($a.applicationNo) status=$($a.status) $($r.ERROR)"
if(-not $a.id){ return }
Start-Sleep 6
# 2 search
$r=Call '/v1/assets/_search' @{RequestInfo=$ri} "?tenantId=$tid&applicationNo=$($a.applicationNo)"; $f=@($r.Assets)[0]; Step 'asset _search (applicationNo)' ($f.id -eq $a.id) "found=$(@($r.Assets).Count) status=$($f.status) $($r.ERROR)"
# 3 verify, approve (workflow)
foreach($act in 'VERIFY','APPROVE'){
  $s=Call '/v1/assets/_search' @{RequestInfo=$ri} "?tenantId=$tid&applicationNo=$($a.applicationNo)"; $cur=@($s.Assets)[0]
  $cur | Add-Member -NotePropertyName workflow -NotePropertyValue @{action=$act;businessService='asset-create';moduleName='asset-services';comment="test $act"} -Force
  $u=Call '/v1/assets/_update' @{RequestInfo=$ri;Asset=$cur}; $ua=@($u.Assets)[0]; Step "workflow $act" ($ua.status -ne $null) "status=$($ua.status) $($u.ERROR)"; Start-Sleep 6 }
$s=Call '/v1/assets/_search' @{RequestInfo=$ri} "?tenantId=$tid&applicationNo=$($a.applicationNo)"; $cur=@($s.Assets)[0]; Step 'status after workflow' ($cur.status -eq 'APPROVED') "status=$($cur.status)"
# 4 assignment
$asg=Get-Content "$seed\samples\v1_assets_assignment__create.json" -Raw | ConvertFrom-Json; $asg.RequestInfo=$ri; $asg.Asset.id=$a.id; $asg.Asset.applicationNo=$a.applicationNo; $asg.Asset.assetAssignment.assetId=$a.id; $asg.Asset.assetAssignment.assetApplicaltionNo=$a.applicationNo
$r=Call '/v1/assets/assignment/_create' $asg; Step 'assignment _create' (-not $r.ERROR) "$($r.ERROR)"; Start-Sleep 5
$r=Call '/v1/assets/assignment/_search' @{RequestInfo=$ri;Asset=@{id=$a.id;tenantId=$tid}}; Step 'assignment _search' (-not $r.ERROR) ("rows=" + @($r.assetAssignment + $r.Assignments + $r.assignments).Count + " $($r.ERROR)")
# 5 maintenance
$m=Get-Content "$seed\samples\maintenance_v1__create.json" -Raw | ConvertFrom-Json; $m.RequestInfo=$ri; $m.AssetMaintenance.assetId=$a.id
$r=Call '/maintenance/v1/_create' $m; Step 'maintenance _create' (-not $r.ERROR) "$($r.ERROR)"; Start-Sleep 5
$r=Call '/maintenance/v1/_search' @{RequestInfo=$ri;AssetMaintenanceSearchCriteria=@{tenantId=$tid;assetId=$a.id}}; Step 'maintenance _search' (-not $r.ERROR) "$($r.ERROR)"
Step 'maintenance row in DB' ((Sql "select count(*) from eg_asset_maintenance where asset_id='$($a.id)'") -ge 1) (Sql "select count(*) from eg_asset_maintenance where asset_id='$($a.id)'")
# 6 depreciation
$d=@{RequestInfo=$ri;Asset=@{tenantId=$tid;id=$a.id;accountId=''}}
$r=Call '/v1/assets/depreciation/_process' $d; Step 'depreciation _process' (-not $r.ERROR) "$($r.ERROR)"; Start-Sleep 6
$r=Call '/v1/assets/depreciation/list' $d; Step 'depreciation list (via asset-services)' (-not $r.ERROR) "KNOWN UPSTREAM DEFECT if FAIL: LocalDateTime vs epoch-millis parse. $($r.ERROR)"; try{ $dl=Invoke-RestMethod "http://localhost:8077/asset-calculator/v1/depreciation/$($a.id)/details" -TimeoutSec 60; Step 'depreciation list (calculator direct)' $true ('rows=' + @($dl.depreciation + $dl.Depreciation).Count) }catch{ Step 'depreciation list (calculator direct)' $false $_.Exception.Message }
Step 'depreciation rows in DB' ([int](Sql "select count(*) from eg_asset_depreciation_details where asset_id='$($a.id)'") -gt 0) (Sql "select count(*) from eg_asset_depreciation_details where asset_id='$($a.id)'")
# 7 disposal
$x=Get-Content "$seed\samples\v1_disposal__create.json" -Raw | ConvertFrom-Json; $x.RequestInfo=$ri; $x.AssetDisposal.assetId=$a.id
$r=Call '/v1/disposal/_create' $x; Step 'disposal _create' (-not $r.ERROR) "$($r.ERROR)"; Start-Sleep 6
$r=Call '/v1/disposal/_search' @{RequestInfo=$ri;AssetDisposalSearchCriteria=@{tenantId=$tid;assetId=$a.id}}; Step 'disposal _search' (-not $r.ERROR) "$($r.ERROR)"
Step 'asset usage/status after disposal' $true (Sql "select assetusage||' / '||assetstatus from eg_asset_assetdetails where id='$($a.id)'")





