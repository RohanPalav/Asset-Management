# Runs every asset report (report service, through the gateway) and compares row counts with the database.
$gw='http://localhost:8100'
function Login($u){ (Invoke-RestMethod -Method Post -Uri "$gw/user/oauth/token" -Headers @{Authorization='Basic ZWdvdi11c2VyLWNsaWVudDo='} -ContentType 'application/x-www-form-urlencoded' -Body "grant_type=password&scope=read&username=$u&password=eGov%40123&tenantId=pg.citya&userType=EMPLOYEE").access_token }
function Sql($q){ ((docker exec upyog-asset-postgres psql -U postgres -d upyog_asset -t -A -c $q) -join ' ').Trim() }
function Report($tok,$name,$params){
  $b=@{RequestInfo=@{apiId='x';ver='1';ts=[int64](Get-Date -UFormat %s)*1000;authToken=$tok;msgId='t|en_IN'};tenantId='pg.citya';reportName=$name;searchParams=$params}|ConvertTo-Json -Depth 8
  try{ (Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$gw/report/rainmaker-asset/$name/_get?tenantId=pg.citya" -ContentType 'application/json' -Body $b -TimeoutSec 120).Content | ConvertFrom-Json }
  catch{ $m=''; try{ $m=(New-Object IO.StreamReader($_.Exception.Response.GetResponseStream())).ReadToEnd() }catch{ $m=$_.Exception.Message }; [pscustomobject]@{ERROR=$m.Substring(0,[Math]::Min(260,$m.Length))} } }
$from=@(@{name='fromDate';input=1735689600000},@{name='toDate';input=1893456000000})
$tests=@(
 @{n='AssetapplicationReport';p=$from;db="select count(*) from eg_asset_assetdetails"},
 @{n='AssetapplicationReportULBwise';p=$from;db="select count(*) from eg_asset_assetdetails"},
 @{n='AssetAssignmentReport';p=$from;db="select count(*) from eg_asset_assignmentdetails"},
 @{n='AssetDisposalReport';p=$from;db="select count(*) from eg_asset_disposal_details"},
 @{n='AssetMaintenanceReport';p=$from;db="select count(*) from eg_asset_maintenance"},
 @{n='AssetCountReport';p=$from;db="select count(distinct parentcategory) from eg_asset_assetdetails"},
 @{n='AssetDepreciationReport';p=@();db="select count(*) from eg_asset_depreciation_details"},
 @{n='AssetValuationReport';p=@();db="select count(distinct department) from eg_asset_assetdetails where status='APPROVED'"},
 @{n='LandReport';p=@();db="select count(*) from eg_asset_assetdetails where parentcategory='LAND'"},
 @{n='DetailedBuildingAssetsReport';p=@();db="select count(*) from eg_asset_assetdetails where parentcategory='BUILDING'"},
 @{n='PlantsMachineryReport';p=@();db="select count(*) from eg_asset_assetdetails where parentcategory='PLANTS_MACHINERY'"})
foreach($role in 'ASSETAPPROVER','ASSETALLOCATOR'){
 $tok=Login $role; "--- as $role"
 foreach($t in $tests){ $r=Report $tok $t.n $t.p
  if($r.ERROR){ "{0,-34} FAIL  {1}" -f $t.n,$r.ERROR } else { $rows=@($r.reportData).Count; $dbn=Sql $t.db; "{0,-34} {1}  rows={2} db={3} cols={4}" -f $t.n,$(if($rows -ge 1){'PASS'}else{'EMPTY'}),$rows,$dbn,@($r.reportHeader).Count } } }
