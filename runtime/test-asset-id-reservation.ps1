# Checks the "asset id shown on the form" feature: reserve an id from idgen (what the form does), create an asset that sends it as
# additionalDetails.reservedAssetNo, and confirm the saved application number equals the id the form showed. Then reuse the same
# reserved id and confirm the backend does NOT duplicate it. Creates 2 small test assets (kept).
$gw='http://localhost:8100'; $tid='pg.citya'
function Step($n,$ok,$d){ "{0,-52} {1}  {2}" -f $n,$(if($ok){'PASS'}else{'FAIL'}),$d }
$tok=(Invoke-RestMethod -Method Post -Uri "$gw/user/oauth/token" -Headers @{Authorization='Basic ZWdvdi11c2VyLWNsaWVudDo='} -ContentType 'application/x-www-form-urlencoded' -Body "grant_type=password&scope=read&username=ASSETINITIATOR&password=eGov%40123&tenantId=$tid&userType=EMPLOYEE").access_token
function Call($path,$body){ $body.RequestInfo=@{apiId='Rainmaker';ver='1.0';authToken=$tok;msgId='t|en_IN'}; try{ Invoke-RestMethod -Method Post -Uri "$gw$path" -ContentType 'application/json' -Body ($body|ConvertTo-Json -Depth 25) -TimeoutSec 180 }catch{ @{ERROR=$_.ErrorDetails.Message} } }
function Upload($name){ $f="$env:TEMP\$name"; Set-Content $f "id test $name $(Get-Date -Format o)"; $o=curl.exe -s -X POST "$gw/filestore/v1/files" -H "auth-token: $tok" -F "tenantId=pg" -F "module=asset" -F "file=@$f;type=text/plain"; ($o|ConvertFrom-Json).files[0].fileStoreId }
$fs=@('RECIEPTPHOTO','ASSETPHOTO','ANYSUPPORTINGDOCUMENT') | % { $id=Upload "$_.txt"; @{documentType="OWNER.$_";fileStoreId=$id;documentUid=$id;latitude=$null;longitude=$null} }
$loc=@{code='VW1L2';area='Papdy';i18nKey='PG_CITYA_REVENUE_VW1L2';latitude='30.9566';longitude='75.8515'}
function Make($name,$reserved){
  $ad=@{assetParentCategory=@{code='IT'};modeOfPossessionOrAcquisition=@{code='PURCHASE'};depriciationRate=20;depriciationMethod=@{code='STRAIGHT_LINE_METHOD'};brand='Test';manufacturer='Test';reservedAssetNo=$reserved}
  $a=@{accountId='';tenantId=$tid;assetBookRefNo='REG/2026/IT';assetName=$name;description='asset id reservation test';assetClassification='MOVABLE';assetParentCategory='IT';assetCategory='COMPUTERS_AND_LAPTOPS';assetSubCategory='LAPTOP_COMPUTERS';department='DEPT_7';assetUsage='IN_USE';financialYear='2025-26';sourceOfFinance='MUNICIPAL_FUNDS';applicationNo='';approvalDate='';applicationDate='';status='';modeOfPossessionOrAcquisition='PURCHASE';invoiceDate=1748736000;invoiceNumber='INV-ID-01';purchaseDate=1748736000;purchaseOrderNumber='PO-ID-01';assetAge='0';location='30.9566, 75.8515';lifeOfAsset='5';purchaseCost=50000;acquisitionCost=0;bookValue=50000;originalBookValue=50000;islegacyData=$false;minimumValue=0;assetStatus='1';action='';businessService='asset-create';addressDetails=@{addressLine1='Ring Road';addressLine2='Near Main Chowk';doorNo='P-101';street='Ring Road';pincode='401202';city='Vasai';locality=$loc};documents=$fs;workflow=@{action='INITIATE';businessService='asset-create';moduleName='asset-services'};additionalDetails=$ad}
  $r=Call '/asset-services/v1/assets/_create' @{Asset=$a}; @($r.Assets)[0] }
$res=Call '/egov-idgen/id/_generate' @{idRequests=@(@{idName='asset.applicationNo';tenantId=$tid;format='PG-[CITY.CODE]-[cy:yyyy]-A-[SEQ_EG_ASSET_ID]'})}
$raw=$res.idResponses[0].id; $shown=$raw.Replace('A','I')
$x=Make 'Laptop - id reservation test 1' $raw
Step "saved number equals the id shown on the form" ($x.applicationNo -eq $shown) "form showed $shown, saved $($x.applicationNo)"
Start-Sleep 4
$y=Make 'Laptop - id reservation test 2 (same id reused)' $raw
Step "re-used id is not duplicated" ($y.applicationNo -and $y.applicationNo -ne $shown) "second saved as $($y.applicationNo)"
