# Registry lifecycle on APPROVED assets, through the gateway with RBAC on. Official role mapping: APPROVER = depreciation/disposal/maintenance/search, ALLOCATOR = assign/return only:
# depreciation for every asset, assign + return, dispose, searches. Data is kept.
$ErrorActionPreference='Continue'
$gw='http://localhost:8100'; $tid='pg.citya'
function Step($n,$ok,$d){ "{0,-48} {1}  {2}" -f $n,$(if($ok){'PASS'}else{'FAIL'}),$d }
function Login($u){ (Invoke-RestMethod -Method Post -Uri "$gw/user/oauth/token" -Headers @{Authorization='Basic ZWdvdi11c2VyLWNsaWVudDo='} -ContentType 'application/x-www-form-urlencoded' -Body "grant_type=password&scope=read&username=$u&password=eGov%40123&tenantId=$tid&userType=EMPLOYEE").access_token }
function Call($tok,$path,$body){ $body['RequestInfo']=@{apiId='Rainmaker';ver='1.0';authToken=$tok;msgId='t|en_IN'}
  try{ Invoke-RestMethod -Method Post -Uri "$gw$path" -ContentType 'application/json' -Body ($body|ConvertTo-Json -Depth 25) -TimeoutSec 180 }catch{ $m=$_.ErrorDetails.Message; if(-not $m -and $_.Exception.Response){ try{ $m=(New-Object IO.StreamReader($_.Exception.Response.GetResponseStream())).ReadToEnd() }catch{} }; [pscustomobject]@{ERROR=$(if($m){$m.Substring(0,[Math]::Min(300,$m.Length))}else{$_.Exception.Message})} } }
function Sql($q){ (docker exec upyog-asset-postgres psql -U postgres -d upyog_asset -t -A -c $q) -join ' ' }
$t=Login 'ASSETAPPROVER'; Step 'login ASSETAPPROVER' ($t -ne $null) ''; $al=Login 'ASSETALLOCATOR'; Step 'login ASSETALLOCATOR' ($al -ne $null) ''
$assets=@(docker exec upyog-asset-postgres psql -U postgres -d upyog_asset -t -A -F '|' -c "select id,applicationno,assettype from eg_asset_assetdetails where status='APPROVED' order by createdtime;" | % { $x=$_ -split '\|'; [pscustomobject]@{id=$x[0];app=$x[1]} })
Step 'approved assets found' ($assets.Count -ge 8) "$($assets.Count)"
# depreciation for every approved asset
foreach($a in $assets){ $r=Call $t '/asset-services/v1/assets/depreciation/_process' @{Asset=@{tenantId=$tid;id=$a.id;accountId=''}}; Step "depreciation $($a.app)" (-not $r.ERROR) $("$($r.ERROR)" -replace '\{.*?"message":"([^"]*)".*','$1'); Start-Sleep 2 }
Start-Sleep 6
Step 'depreciation rows total' ([int](Sql "select count(*) from eg_asset_depreciation_details") -gt 0) (Sql "select count(*) from eg_asset_depreciation_details")
$l=Call $t '/asset-services/v1/assets/depreciation/list' @{Asset=@{tenantId=$tid;id=$assets[4].id;accountId=''}}; Step 'depreciation list via asset-services (IT)' (-not $l.ERROR) "$($l.ERROR)"
# assign + return on the IT laptop (I-...)
$it=$assets | ? { $_.app -like '*-I-*' } | Select -First 1
$asg=@{Asset=@{id=$it.id;tenantId=$tid;applicationNo=$it.app;assetAssignment=@{assignmentId='';assetApplicaltionNo=$it.app;assetId=$it.id;assignedUserName='Kunal Gaurav';designation='DESIG_01';department='DEPT_7';assignedDate=1766102400000;isAssigned=$true;allocatedDepartment='DEPT_7';employeeCode='EMP-001'}}}
if([int](Sql "select count(*) from eg_asset_assignmentdetails where assetid='$($it.id)'") -eq 0){ $r=Call $al '/asset-services/v1/assets/assignment/_create' $asg; Step "assign $($it.app) (ALLOCATOR)" (-not $r.ERROR) "$($r.ERROR)"; Start-Sleep 6 } else { Step "assign $($it.app) (already assigned)" $true '' }
$r=Call $t '/asset-services/v1/assets/assignment/_search' @{Asset=@{id=$it.id;tenantId=$tid}}; $row=@($r.assetAssignments | ? {$_})[0]; Step 'assignment search' ($row -ne $null -and -not $r.ERROR) "user=$($row.assignedUserName) assigned=$($row.isAssigned) $($r.ERROR)"
if($row){ $ret=@{Asset=@{id=$it.id;tenantId=$tid;applicationNo=$it.app;assetAssignment=@{assignmentId=$row.assignmentId;assetApplicaltionNo=$it.app;assetId=$it.id;assignedUserName=$row.assignedUserName;designation=$row.designation;department=$row.department;assignedDate=$row.assignedDate;returnDate=1766275200000;isAssigned=$false;allocatedDepartment=$row.allocatedDepartment;employeeCode=$row.employeeCode}}}
  $r=Call $al '/asset-services/v1/assets/assignment/_update' $ret; Step 'return (assignment update, ALLOCATOR)' (-not $r.ERROR) "$($r.ERROR)"; Start-Sleep 6
  Step 'assignment in DB returned' ((Sql "select count(*) from eg_asset_assignmentdetails where assetid='$($it.id)' and isassigned=false") -ge 1) (Sql "select isassigned||' '||coalesce(returndate::text,'') from eg_asset_assignmentdetails where assetid='$($it.id)'") }
# dispose the office chair
$ch=$assets | ? { $_.app -like '*-O-*' } | Select -First 1
$disp=@{AssetDisposal=@{disposalId='';assetId=$ch.id;tenantId=$tid;lifeOfAsset='10';isAssetDisposedInFacility=$false;currentAgeOfAsset=1;disposalDate=1766102400000;reasonForDisposal='Others';amountReceived=1500;purchaserName='Local Scrap Dealer';paymentMode='ONLINE';comments='Registry test disposal';glCode='111111';assetDisposalStatus='DISPOSED';additionalDetails=@{}}}
if([int](Sql "select count(*) from eg_asset_disposal_details where asset_id='$($ch.id)'") -gt 0){ Step "dispose $($ch.app) (already disposed)" $true '' } else { $r=Call $t '/asset-services/v1/disposal/_create' $disp; Step "dispose $($ch.app)" (-not $r.ERROR) "$($r.ERROR)"; Start-Sleep 6 }
Step 'disposal row in DB' ([int](Sql "select count(*) from eg_asset_disposal_details where asset_id='$($ch.id)'") -ge 1) (Sql "select assetusage||' / '||assetstatus from eg_asset_assetdetails where id='$($ch.id)'")
# searches
$s=Call $t "/asset-services/v1/assets/_search?tenantId=$tid&assetParentCategory=IT" @{}; Step 'search by parent category (allocator)' (-not $s.ERROR) "found=$(@($s.Assets).Count) $($s.ERROR)"
