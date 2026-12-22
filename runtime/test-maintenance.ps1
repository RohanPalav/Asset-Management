# Maintenance scheduling & tracking test, through the gateway with RBAC on (maintenance create/update = ASSET_APPROVER in the official role mapping).
# Creates maintenance records for several approved assets, updates one, searches, and checks DB + role denial. Data is kept.
$ErrorActionPreference='Continue'
$gw='http://localhost:8100'; $tid='pg.citya'
function Step($n,$ok,$d){ "{0,-52} {1}  {2}" -f $n,$(if($ok){'PASS'}else{'FAIL'}),$d }
function Login($u){ (Invoke-RestMethod -Method Post -Uri "$gw/user/oauth/token" -Headers @{Authorization='Basic ZWdvdi11c2VyLWNsaWVudDo='} -ContentType 'application/x-www-form-urlencoded' -Body "grant_type=password&scope=read&username=$u&password=eGov%40123&tenantId=$tid&userType=EMPLOYEE").access_token }
function Call($tok,$path,$body){ $body['RequestInfo']=@{apiId='Rainmaker';ver='1.0';authToken=$tok;msgId='t|en_IN'}
  try{ Invoke-RestMethod -Method Post -Uri "$gw$path" -ContentType 'application/json' -Body ($body|ConvertTo-Json -Depth 25) -TimeoutSec 180 }catch{ $m=$_.ErrorDetails.Message; if(-not $m -and $_.Exception.Response){ try{ $m=(New-Object IO.StreamReader($_.Exception.Response.GetResponseStream())).ReadToEnd() }catch{} }; [pscustomobject]@{ERROR=$(if($m){$m.Substring(0,[Math]::Min(300,$m.Length))}else{$_.Exception.Message})} } }
function Sql($q){ (docker exec upyog-asset-postgres psql -U postgres -d upyog_asset -t -A -c $q) -join ' ' }
function Upload($tok,$name){ $f="$env:TEMP\$name"; Set-Content $f "maintenance test file $name $(Get-Date -Format o)"; $o=curl.exe -s -X POST "$gw/filestore/v1/files" -H "auth-token: $tok" -F "tenantId=pg" -F "module=asset" -F "file=@$f;type=text/plain"; ($o|ConvertFrom-Json).files[0].fileStoreId }
$ap=Login 'ASSETAPPROVER'; $ini=Login 'ASSETINITIATOR'; Step 'login APPROVER / INITIATOR' ($ap -and $ini) ''
$docs=@('DOC1','DOC2','DOC3') | % { $id=Upload $ap "maint_$_.txt"; @{documentType="ASSET.MAINTENANCE.$_";fileStoreId=$id;documentUid=$id} }
Step 'upload 3 maintenance documents' (@($docs|? {$_.fileStoreId}).Count -eq 3) ''
function Asset($app){ ,@(docker exec upyog-asset-postgres psql -U postgres -d upyog_asset -t -A -F '|' -c "select id,assetusage,assetstatus from eg_asset_assetdetails where applicationno='$app'") }
function Epoch($d){ [int][double]::Parse((Get-Date $d -UFormat %s)) }
$plans=@(
 @{app='PG-1013-2026-I-000023';label='IT laptop: in warranty, preventive, quarterly';w='IN_WARRANTY';type='PREVENTIVE';cycle='QUARTERLY';pay='ONLINE';date='2026-03-10';next='2026-06-10';cost='1500';vendor='Lenovo Service Centre';desc='Quarterly cleaning and firmware update';parts='Thermal paste';pre='Fan noise, slow boot';post='Normal operation';life='FALSE';yrs=''},
 @{app='PG-1013-2026-P-000021';label='Road roller: AMC, corrective, life extended 2y';w='IN_AMC';type='CORRECTIVE';cycle='YEARLY';pay='BANK_TRANSFER';date='2026-04-02';next='2027-04-02';cost='85000';vendor='Heavy Machinery Services';desc='Hydraulic pump replacement';parts='Hydraulic pump, seals';pre='Loss of drum pressure';post='Full pressure restored';life='TRUE';yrs='2'},
 @{app='PG-1013-2026-V-000024';label='Staff car: no warranty, preventive, half yearly';w='NA';type='PREVENTIVE';cycle='HALF_YEARLY';pay='ONLINE';date='2026-05-15';next='2026-11-15';cost='9500';vendor='City Auto Works';desc='Service, oil and filter change';parts='Engine oil, oil filter, air filter';pre='Service due at 10,000 km';post='Serviced, road tested';life='FALSE';yrs=''},
 @{app='PG-1013-2026-B-000020';label='Office building: AMC, preventive, yearly';w='IN_AMC';type='PREVENTIVE';cycle='YEARLY';pay='BANK_TRANSFER';date='2026-06-20';next='2027-06-20';cost='120000';vendor='Facility Care Pvt Ltd';desc='Annual electrical and plumbing inspection';parts='Switchgear fuses';pre='Minor leakage on 2nd floor';post='Leakage fixed';life='FALSE';yrs=''},
 @{app='PG-1013-2026-S-000022';label='Road stretch: corrective, monthly';w='NA';type='CORRECTIVE';cycle='MONTHLY';pay='ONLINE';date='2026-07-08';next='2026-08-08';cost='42000';vendor='Highway Repairs Co';desc='Pothole filling and edge repair';parts='Bitumen mix';pre='Potholes near junction';post='Surface restored';life='TRUE';yrs='1'})
$made=@()
foreach($p in $plans){
  $a=(Asset $p.app)[0] -split '\|'; $aid=$a[0]
  $m=@{maintenanceId='';assetId=$aid;tenantId=$tid;warrantyStatus=$p.w;assetWarrantyDescription="Warranty note: $($p.w)";amcDetails=$(if($p.w -eq 'IN_AMC'){'AMC with vendor, renews yearly'}else{''});assetMaintenanceDate=(Epoch $p.date);assetNextMaintenanceDate=(Epoch $p.next);maintenanceType=$p.type;paymentType=$p.pay;costOfMaintenance=$p.cost;description=$p.desc;vendor=$p.vendor;maintenanceCycle=$p.cycle;partsAddedOrReplaced=$p.parts;preConditionRemarks=$p.pre;postConditionRemarks=$p.post;isAMCExpired=$false;isWarrantyExpired=$false;assetMaintenanceStatus='REPAIRED';isLifeOfAssetAffected=$p.life;assetMaintenanceIncreasedYear=$p.yrs;documents=$docs}
  $r=Call $ap '/asset-services/maintenance/v1/_create' @{AssetMaintenance=$m}; Step "create: $($p.label)" (-not $r.ERROR) "$($r.ERROR)"; if(-not $r.ERROR){ $made+=$p }; Start-Sleep 3 }
Start-Sleep 5
Step 'maintenance rows in DB' ([int](Sql "select count(*) from eg_asset_maintenance") -ge $made.Count) (Sql "select count(*) from eg_asset_maintenance")
Step 'maintenance documents in DB' ([int](Sql "select count(*) from eg_asset_maintenance_documents") -ge 3*$made.Count) (Sql "select count(*) from eg_asset_maintenance_documents")
# search as APPROVER and INITIATOR (both allowed to search)
$aid=((Asset 'PG-1013-2026-P-000021')[0] -split '\|')[0]
$s=Call $ap '/asset-services/maintenance/v1/_search' @{AssetMaintenanceSearchCriteria=@{tenantId=$tid;assetIds=@($aid)}}; $rows=@($s.assetMaintenance | ? {$_}); Step 'search as APPROVER (road roller)' ((-not $s.ERROR) -and $rows.Count -ge 1) "rows=$($rows.Count) type=$($rows[0].maintenanceType) cost=$($rows[0].costOfMaintenance) $($s.ERROR)"
$s2=Call $ini '/asset-services/maintenance/v1/_search' @{AssetMaintenanceSearchCriteria=@{tenantId=$tid;assetIds=@($aid)}}; Step 'search as INITIATOR (allowed)' (-not $s2.ERROR) "$($s2.ERROR)"
# update: edit the road roller record (UI: Edit Repair and Maintenance)
$row=$rows[0]; if($row){ $row.description='Hydraulic pump replacement (edited: added hose set)'; $row.costOfMaintenance='91000'; $row.partsAddedOrReplaced='Hydraulic pump, seals, hose set'
  $u=Call $ap '/asset-services/maintenance/v1/_update' @{AssetMaintenance=$row}; Step 'update record as APPROVER' (-not $u.ERROR) "$($u.ERROR)"; Start-Sleep 5
  Step 'update persisted' ((Sql "select cost_of_maintenance from eg_asset_maintenance where maintenance_id='$($row.maintenanceId)'") -match '91000') (Sql "select cost_of_maintenance||' / '||description from eg_asset_maintenance where maintenance_id='$($row.maintenanceId)'") }
# role denial
$m=@{maintenanceId='';assetId=$aid;tenantId=$tid;maintenanceType='PREVENTIVE';assetMaintenanceDate=(Epoch '2026-08-01')}
$d=Call $ini '/asset-services/maintenance/v1/_create' @{AssetMaintenance=$m}; Step 'NEG initiator cannot create maintenance' ($d.ERROR -match 'AccessDenied|not authorized') "$($d.ERROR)"
Step 'asset status after maintenance (usage / status)' $true (Sql "select assetusage||' / '||assetstatus from eg_asset_assetdetails where id='$aid'")

