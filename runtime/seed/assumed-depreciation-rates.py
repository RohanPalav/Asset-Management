# LOCAL ASSUMED depreciation rates (SLM %). NOT official UPYOG data: the official ASSET.DepreciationRates master
# has a number for only 9 of 46 categories. Rows filled/added here carry description "LOCAL ASSUMED RATE ..." and
# localAssumption=true. Also extends 'todate' of every row to year 2100 (official rows expire 2025-12-31, so any
# 2026 purchase would find no rate). Writes SQL (psql) and updates the working-copy MDMS json files.
import json, uuid, os, glob
root = r'D:\SAAVI\Asset Management\runtime'
RATES = {}
def put(rate, *cats):
    for c in cats: RATES[c] = rate
put(5,   'ADMINISTRATION','COMMERCIAL','EDUCATION','HEALTH','INDUSTRIAL','RESIDENTIAL','RECREATION','STORAGE','SERVICES','CULTURAL_TOURISM','MARKET_YARDS_STRUCTURES','OFFICE_BUILDINGS')
put(6.66,'DRAINS_INCLUDING_UNDERGROUND_DRAINS_DETAILS','ELECTRICITY','IRRIGATION','LAKES_AND_PONDS','SOLID_WORK','ATHLETIC_FIELDS','WASTE_LANDFILL_SITES')
put(10,  'PLANTS_AND_MACHINERY','ROAD_ROLLER','MISCELLANEOUS_EQUIPMENT','OTHER_EQUIPMENTS','FURNITURES_AND_FIXTURES')
put(15,  'OFFICE_EQUIPMENTS','LMV','HMV','MCWG','EV','VEHICLES')
put(20,  'COMPUTER_ACCESSORIES','IT_CONSUMABLES','NETWORKING_EQUIPMENT','SERVERS','STORAGE_DEVICES')
NOTE = 'LOCAL ASSUMED RATE (SLM %) - not official UPYOG data; set for local testing only'
FAR = 4102444800000  # 2100-01-01
sql = ["BEGIN;"]
# 1) existing DB rows: extend validity for all; fill null rates where depreciation applies
sql.append(f"""UPDATE eg_mdms_data SET data = jsonb_set(data,'{{todate}}','{FAR}'::jsonb) WHERE schemacode='ASSET.DepreciationRates';""")
for c, r in RATES.items():
    sql.append(f"""UPDATE eg_mdms_data SET data = data || jsonb_build_object('rate',{r},'method','SLM','description','{NOTE}','localAssumption',true) WHERE schemacode='ASSET.DepreciationRates' AND uniqueidentifier='{c}' AND (data->>'rate' IS NULL) AND COALESCE(data->>'isDepreciationApplicable','true')='true';""")
    row = {"rate": r, "minimumAmount": 0, "fromDate": 1420085675000, "todate": FAR, "assetCategory": c, "description": NOTE, "active": True, "isDepreciationApplicable": True, "code": c, "method": "SLM", "localAssumption": True}
    js = json.dumps(row).replace("'", "''")
    sql.append(f"""INSERT INTO eg_mdms_data(id,tenantid,uniqueidentifier,schemacode,data,isactive,createdby,createdtime,lastmodifiedtime) SELECT '{uuid.uuid4()}','pg','{c}','ASSET.DepreciationRates','{js}'::jsonb,true,'local',(extract(epoch from now())*1000)::bigint,(extract(epoch from now())*1000)::bigint WHERE NOT EXISTS (SELECT 1 FROM eg_mdms_data WHERE schemacode='ASSET.DepreciationRates' AND uniqueidentifier='{c}');""")
sql.append("COMMIT;")
open(os.path.join(root,'seed','assumed-depreciation-rates.sql'),'w',encoding='utf-8').write('\n'.join(sql))
# 2) working-copy json files (file-based MDMS fallback)
for f in glob.glob(os.path.join(root,'mdms-data','pg','asset-service*','DepreciationRates.json')) + glob.glob(os.path.join(root,'mdms-data','pg','asset-services-masters','DepreciationRates.json')):
    d = json.load(open(f, encoding='utf-8-sig')); k = [x for x in d if isinstance(d[x], list)][0]; lst = d[k]; have = {x.get('assetCategory') for x in lst}
    for x in lst:
        x['todate'] = FAR
        c = x.get('assetCategory')
        if c in RATES and x.get('rate') is None and x.get('isDepreciationApplicable', True):
            x.update({'rate': RATES[c], 'method': 'SLM', 'description': NOTE, 'localAssumption': True})
    for c, r in RATES.items():
        if c not in have: lst.append({"rate": r, "minimumAmount": 0, "fromDate": 1420085675000, "todate": FAR, "assetCategory": c, "description": NOTE, "active": True, "isDepreciationApplicable": True, "code": c, "method": "SLM", "localAssumption": True})
    json.dump(d, open(f, 'w', encoding='utf-8'), indent=2, ensure_ascii=False); print('updated', f)
print(len(RATES), 'categories')
