# Registry + role-separation test (all calls go through the local gateway on :8100 with RBAC on).
# Creates one asset per parent category as ASSETINITIATOR, then VERIFY (ASSETVERIFIER) and APPROVE (ASSETAPPROVER).
# Test users (password eGov@123): ASSETINITIATOR, ASSETVERIFIER, ASSETAPPROVER, ASSETALLOCATOR. Data is kept (not deleted).
param([switch]$NoCreate,[switch]$Resume,[switch]$RoleCheck,[switch]$Extra,[switch]$RejectFlow)
$ErrorActionPreference='Continue'
$gw='http://localhost:8100'; $tid='pg.citya'; $pw='eGov@123'
function Step($n,$ok,$d){ "{0,-46} {1}  {2}" -f $n,$(if($ok){'PASS'}else{'FAIL'}),$d }
function Login($u){
  $r=Invoke-RestMethod -Method Post -Uri "$gw/user/oauth/token" -Headers @{Authorization='Basic ZWdvdi11c2VyLWNsaWVudDo='} -ContentType 'application/x-www-form-urlencoded' -Body "grant_type=password&scope=read&username=$u&password=$([uri]::EscapeDataString($pw))&tenantId=$tid&userType=EMPLOYEE" -TimeoutSec 60
  return $r.access_token }
function Call($tok,$path,$body){ $body.RequestInfo=@{apiId='Rainmaker';ver='1.0';authToken=$tok;msgId='t|en_IN'}
  try{ Invoke-RestMethod -Method Post -Uri "$gw$path" -ContentType 'application/json' -Body ($body|ConvertTo-Json -Depth 25) -TimeoutSec 180 }catch{ $m=$_.ErrorDetails.Message; if(-not $m -and $_.Exception.Response){ try{ $m=(New-Object IO.StreamReader($_.Exception.Response.GetResponseStream())).ReadToEnd() }catch{} }; [pscustomobject]@{ERROR=$(if($m){$m.Substring(0,[Math]::Min(400,$m.Length))}else{$_.Exception.Message}); HTTP=$_.Exception.Response.StatusCode.value__} } }
function Upload($tok,$name){ $f="$env:TEMP\$name"; Set-Content $f "local test file $name $(Get-Date -Format o)"; $o=curl.exe -s -X POST "$gw/filestore/v1/files" -H "auth-token: $tok" -F "tenantId=pg" -F "module=asset" -F "file=@$f;type=text/plain"; ($o|ConvertFrom-Json).files[0].fileStoreId }
$tok=@{}; foreach($u in 'ASSETINITIATOR','ASSETVERIFIER','ASSETAPPROVER','ASSETALLOCATOR'){ try{ $tok[$u]=Login $u }catch{ $tok[$u]=$null }; Step "login $u" ($tok[$u] -ne $null) '' }
if($NoCreate){ return }
if($Resume){ $res=@(docker exec upyog-asset-postgres psql -U postgres -d upyog_asset -t -A -F '|' -c "select assettype,applicationno from eg_asset_assetdetails where status='INITIATED' order by createdtime;" | % { $x=$_ -split '\|'; [pscustomobject]@{p=$x[0];app=$x[1]} }) }
else {
$fs=@('RECIEPTPHOTO','ASSETPHOTO','ANYSUPPORTINGDOCUMENT') | % { $id=Upload $tok.ASSETINITIATOR "$_.txt"; @{documentType="OWNER.$_";fileStoreId=$id;documentUid=$id;latitude=$null;longitude=$null} }
Step 'filestore upload (3 files)' ((@($fs|? {$_.fileStoreId}).Count) -eq 3) ''
$loc=@{code='VW1L2';area='Papdy';i18nKey='PG_CITYA_REVENUE_VW1L2';latitude='30.9566';longitude='75.8515'}
$now=[int][double]::Parse((Get-Date -UFormat %s))
$specs=@(
 @{n='City Park - Model Town';cls='IMMOVABLE';p='LAND';c='PARKS';s='NA';dep='DEPT_5';use='IN_USE';cost=4500000;life=0;rate=0;add=@{landStatus=@{code='OWNED'};area='2400';unitsofMeasurments=@{code='SQUARE_METER'};isitFenced=@{code='YES'};anyBuiltup=@{code='NO'}}},
 @{n='Zonal Office Building';cls='IMMOVABLE';p='BUILDING';c='OFFICE_BUILDINGS';s='NA';dep='DEPT_6';use='IN_USE';cost=12500000;life=50;rate=2;add=@{dimensions='40x25';unitsofMeasurments=@{code='SQUARE_METER'};totalCarpetArea='820';floorNo='3';plotArea='1200';plinthArea='950'}},
 @{n='Road Roller 8 Tonne';cls='MOVABLE';p='PLANTS_MACHINERY';c='ROAD_ROLLER';s='NA';dep='DEPT_2';use='IN_USE';cost=2750000;life=15;rate=10;add=@{capacity='8 tonne';shiftsUsed='1';yearOfCommencement='2025'}},
 @{n='Ring Road Stretch A';cls='IMMOVABLE';p='SERVICE';c='ROAD_INFRASTRUCTURE';s='ROADS_STREETS_LANES';dep='DEPT_2';use='IN_USE';cost=8600000;life=20;rate=5;add=@{totalLength='3200';protectionLength='600';drainageLength='3100';numOfFootpath='2';numOfBusStop='4'}},
 @{n='Laptop - Accounts Section';cls='MOVABLE';p='IT';c='COMPUTERS_AND_LAPTOPS';s='LAPTOP_COMPUTERS';dep='DEPT_7';use='IN_USE';cost=68000;life=5;rate=20;add=@{brand='Lenovo';manufacturer='Lenovo India';warranty=@{code='3_YEAR'}}},
 @{n='Staff Car - Hatchback';cls='MOVABLE';p='VEHICLE';c='LMV';s='NA';dep='DEPT_4';use='IN_USE';cost=720000;life=8;rate=15;add=@{registrationNumber='DL 1C 4321';engineNumber='ENG98765';chasisNumber='CHS12345';parkingLocation='Zonal Office Basement'}},
 @{n='Office Chair - Revenue Branch';cls='MOVABLE';p='OTHER';c='FURNITURES_AND_FIXTURES';s='OFFICE_CHAIR';dep='DEPT_7';use='IN_USE';cost=7500;life=10;rate=10;add=@{}})
$extraSpecs=@(
 @{n='Community Hall - Sector 4';cls='IMMOVABLE';p='BUILDING';c='PUBLIC_FACILITIES';s='NA';dep='DEPT_6';use='IN_USE';cost=9800000;life=40;rate=15;add=@{dimensions='30x20';unitsofMeasurments=@{code='SQUARE_METER'};totalCarpetArea='520';floorNo='2';plotArea='900';plinthArea='640'}},
 @{n='Vacant Plot - Industrial Area';cls='IMMOVABLE';p='LAND';c='VACANT_LAND';s='NA';dep='DEPT_5';use='IN_USE';cost=15000000;life=0;rate=0;add=@{landStatus=@{code='OWNED'};area='5200';unitsofMeasurments=@{code='SQUARE_METER'};isitFenced=@{code='NO'};anyBuiltup=@{code='NO'}}},
 @{n='Water Pipeline - Zone West';cls='IMMOVABLE';p='SERVICE';c='WATER_WORK_DISTRIBUTION';s='PIPELINE';dep='DEPT_3';use='IN_USE';cost=5400000;life=30;rate=10;add=@{totalLength='4200';protectionLength='0'}},
 @{n='Garbage Truck';cls='MOVABLE';p='OTHER';c='VEHICLES';s='NA';dep='DEPT_3';use='IN_USE';cost=3100000;life=10;rate=15;add=@{registrationNumber='DL 1L 7788';engineNumber='ENG55221';chasisNumber='CHS99871';parkingLocation='Depot A'}},
 @{n='Photocopier - Front Office';cls='MOVABLE';p='OTHER';c='OFFICE_EQUIPMENTS';s='NA';dep='DEPT_7';use='IN_USE';cost=145000;life=8;rate=15;add=@{}})
if($Extra){ $specs=$extraSpecs }
if($RejectFlow){ $RoleCheck=$false; $specs=@($specs | ? { $_.p -eq 'BUILDING' }); $specs[0].n='Ward Office - Reject Flow Test' }
if($RoleCheck){ $specs=@($specs | ? { $_.p -eq 'IT' }); $specs[0].n='Laptop - Role Check' }
$res=@()
foreach($sp in $specs){
  $ad=@{assetParentCategory=@{code=$sp.p}; modeOfPossessionOrAcquisition=@{code='PURCHASE'}; depriciationRate=$sp.rate; depriciationMethod=@{code='STRAIGHT_LINE_METHOD'}}; foreach($k in $sp.add.Keys){ $ad[$k]=$sp.add[$k] }
  $a=@{accountId='';tenantId=$tid;assetBookRefNo="REG/2026/$($sp.p)";assetName=$sp.n;description="Test asset - $($sp.p)";assetClassification=$sp.cls;assetParentCategory=$sp.p;assetCategory=$sp.c;assetSubCategory=$sp.s;department=$sp.dep;assetUsage=$sp.use;financialYear='2025-26';sourceOfFinance='MUNICIPAL_FUNDS';applicationNo='';approvalDate='';applicationDate='';status='';modeOfPossessionOrAcquisition='PURCHASE';invoiceDate=1748736000;invoiceNumber="INV-$($sp.p)-01";purchaseDate=1748736000;purchaseOrderNumber="PO-$($sp.p)-01";assetAge='0';location='30.9566, 75.8515';lifeOfAsset="$($sp.life)";purchaseCost=$sp.cost;acquisitionCost=$sp.cost;bookValue=$sp.cost;originalBookValue=$sp.cost;islegacyData=$false;minimumValue=0;assetStatus='1';action='';businessService='asset-create';
     addressDetails=@{addressLine1='Ring Road';addressLine2='Near Main Chowk';doorNo='P-101';street='Ring Road';pincode='401202';city='Vasai';locality=$loc};documents=$fs;workflow=@{action='INITIATE';businessService='asset-create';moduleName='asset-services'};additionalDetails=$ad}
  $r=Call $tok.ASSETINITIATOR '/asset-services/v1/assets/_create' @{Asset=$a}; $x=@($r.Assets)[0]
  Step "create $($sp.p) as INITIATOR" ($x.applicationNo -ne $null) "appNo=$($x.applicationNo) status=$($x.status) $($r.ERROR)"
  if($x.applicationNo){ $res+=[pscustomobject]@{p=$sp.p;app=$x.applicationNo} } ; Start-Sleep 3 }
}
Start-Sleep 6
function Act($user,$app,$action){ $s=Call $tok[$user] ("/asset-services/v1/assets/_search?tenantId=pg.citya&applicationNo=$app") @{}; $cur=@($s.Assets)[0]
  $cur | Add-Member -NotePropertyName workflow -NotePropertyValue @{action=$action;businessService='asset-create';moduleName='asset-services';comment="$action by $user"} -Force
  if(-not $cur){ return [pscustomobject]@{ERROR='search returned nothing'} }; $u=Call $tok[$user] '/asset-services/v1/assets/_update' @{Asset=$cur}; return $u }
if($RejectFlow){
  $app=$res[0].app; Start-Sleep 6
  function Show($label,$r,$want){ Step $label ((-not $r.ERROR) -and @($r.Assets)[0].status -eq $want) ("status=" + @($r.Assets)[0].status + " $($r.ERROR)") }
  Show 'VERIFIER REJECTs (-> REJECTED)' (Act 'ASSETVERIFIER' $app 'REJECT') 'REJECTED'; Start-Sleep 6
  $s=Call $tok.ASSETINITIATOR ("/asset-services/v1/assets/_search?tenantId=pg.citya&applicationNo=$app") @{}; $cur=@($s.Assets)[0]
  $cur.assetName='Ward Office - Edited After Reject'; $cur.purchaseCost=9100000
  $cur | Add-Member -NotePropertyName workflow -NotePropertyValue @{action='SUBMIT';businessService='asset-create';moduleName='asset-services';comment='edited and resubmitted'} -Force
  $u=Call $tok.ASSETINITIATOR '/asset-services/v1/assets/_update' @{Asset=$cur}; Show 'INITIATOR edits + SUBMIT (-> INITIATED)' $u 'INITIATED'; Start-Sleep 6
  Show 'VERIFIER VERIFY' (Act 'ASSETVERIFIER' $app 'VERIFY') 'VERIFIED'; Start-Sleep 6
  Show 'APPROVER APPROVE' (Act 'ASSETAPPROVER' $app 'APPROVE') 'APPROVED'; Start-Sleep 6
  docker exec upyog-asset-postgres psql -U postgres -d upyog_asset -t -A -c "select applicationno,status,purchasecost from eg_asset_assetdetails where applicationno='$app'"
  docker exec upyog-asset-postgres psql -U postgres -d upyog_asset -t -A -F ' -> ' -c "select action,status from eg_wf_processinstance_v2 where businessid='$app' order by createdtime"
  return }
if($RoleCheck){
  $app=$res[0].app; Start-Sleep 6
  function Attempt($user,$action){ $r=Act $user $app $action; if($r.ERROR){ "{0,-15} {1,-8} DENIED  http={2} {3}" -f $user,$action,$r.HTTP,$r.ERROR.Substring(0,[Math]::Min(200,$r.ERROR.Length)) } else { "{0,-15} {1,-8} ALLOWED status={2}" -f $user,$action,@($r.Assets)[0].status } }
  Attempt 'ASSETINITIATOR' 'VERIFY'; Attempt 'ASSETINITIATOR' 'APPROVE'; Attempt 'ASSETALLOCATOR' 'VERIFY'; Attempt 'ASSETAPPROVER' 'APPROVE'; Attempt 'ASSETVERIFIER' 'APPROVE'
  Attempt 'ASSETVERIFIER' 'VERIFY'; Start-Sleep 6; Attempt 'ASSETVERIFIER' 'VERIFY'; Attempt 'ASSETINITIATOR' 'APPROVE'; Attempt 'ASSETAPPROVER' 'APPROVE'; Start-Sleep 6
  docker exec upyog-asset-postgres psql -U postgres -d upyog_asset -t -A -c "select applicationno,status from eg_asset_assetdetails where applicationno='$app'"; return }
# negative checks on the first asset
$f=$res[0].app
$u=Act 'ASSETINITIATOR' $f 'VERIFY'; Step 'NEG initiator cannot VERIFY' ($u.ERROR -ne $null) "$($u.ERROR)".Substring(0,[Math]::Min(120,"$($u.ERROR)".Length))
$u=Act 'ASSETVERIFIER' $f 'APPROVE'; Step 'NEG verifier cannot APPROVE (before verify)' ($u.ERROR -ne $null) "$($u.ERROR)".Substring(0,[Math]::Min(120,"$($u.ERROR)".Length))
$u=Act 'ASSETALLOCATOR' $f 'VERIFY'; Step 'NEG allocator cannot VERIFY' ($u.ERROR -ne $null) "$($u.ERROR)".Substring(0,[Math]::Min(120,"$($u.ERROR)".Length))
foreach($r in $res){ $v=Act 'ASSETVERIFIER' $r.app 'VERIFY'; Step "VERIFY $($r.p) as VERIFIER" ($v.ERROR -eq $null) "$($v.ERROR)"; Start-Sleep 5
  $v=Act 'ASSETAPPROVER' $r.app 'APPROVE'; Step "APPROVE $($r.p) as APPROVER" ($v.ERROR -eq $null) "$($v.ERROR)"; Start-Sleep 5 }
Start-Sleep 5
docker exec upyog-asset-postgres psql -U postgres -d upyog_asset -t -A -F ' | ' -c "select applicationno,assettype,status from eg_asset_assetdetails order by createdtime;"
