# GENERATES PLACEHOLDER English labels (en_IN) for the UI i18n keys found in the UI source.
# The official UPYOG localization messages are NOT in the public repos; these are readable stand-ins, not official wording.
import re, json, os, sys, subprocess
root = r'D:\SAAVI\Asset Management'
pk = root + r'\upyog-src\frontend\upyog-ui\web\micro-ui-internals\packages'
dirs = [pk, root+r'\upyog-src\frontend\upyog-ui\web\src']  # whole UI source (v2: v1 missed shared components)
rx = re.compile(r'''["'`]([A-Z][A-Z0-9]*(?:[_.][A-Za-z0-9]+)+)["'`]''')
keys = set()
for d in dirs:
    for dp, dn, fn in os.walk(d):
        dn[:] = [x for x in dn if x not in ('node_modules', 'dist', 'build')]
        for f in fn:
            if f.endswith(('.js', '.jsx', '.json')) and not f.endswith('.min.js'):
                try: s = open(os.path.join(dp, f), encoding='utf-8', errors='ignore').read()
                except: continue
                for m in rx.findall(s):
                    if 5 <= len(m) <= 120 and not m.startswith(('SELECT_', 'HTTP')) : keys.add(m)
# MDMS-derived
ten = json.load(open(root + r'\runtime\mdms-data\pg\tenant\tenants.json', encoding='utf-8'))['tenants']
labels = {}
for t in ten:
    labels['TENANT_TENANTS_' + t['code'].replace('.', '_').upper()] = t.get('name') or t['code']
    keys.add('TENANT_TENANTS_' + t['code'].replace('.', '_').upper())
for r in ['EMPLOYEE', 'ASSET_INITIATOR', 'ASSET_VERIFIER', 'ASSET_APPROVER', 'ASSET_ADMINISTRATOR']:
    keys.add('ACCESSCONTROL_ROLES_ROLES_' + r)
ACR = {'ID', 'ULB', 'GST', 'PAN', 'URL', 'OTP', 'DOB', 'AMC', 'SLM', 'DBM', 'GIS', 'IT', 'HRMS', 'UOM', 'FY', 'GL', 'PDF', 'NA', 'PT', 'TL', 'WS', 'SW'}

# ---- v2: names and dynamic keys derived from the MDMS working copy and the workflow definition ----
names = {}
md = root + r'\runtime\mdms-data\pg'
for sub in ('asset-service-v2', 'asset-services-masters', 'common-masters'):
    for fn in os.listdir(os.path.join(md, sub)):
        if not fn.endswith('.json'): continue
        try: doc = json.load(open(os.path.join(md, sub, fn), encoding='utf-8-sig'))
        except Exception: continue
        for mk, items in doc.items():
            if isinstance(items, list):
                for it in items:
                    if isinstance(it, dict) and it.get('code') and it.get('name') and it['code'] != 'NA':
                        names.setdefault(it['code'], it['name'])
for dep in json.load(open(md + r'\common-masters\Department.json', encoding='utf-8-sig'))['Department']:
    k = 'COMMON_MASTERS_DEPARTMENT_' + dep['code']; labels[k] = dep['name']; keys.add(k)
for des in json.load(open(md + r'\common-masters\Designation.json', encoding='utf-8-sig')).get('Designation', []):
    k = 'COMMON_MASTERS_DESIGNATION_' + des['code']; labels[k] = des['name']; keys.add(k)
for code, nm in names.items():
    for k in (code, 'AST_' + code, 'ASSET_' + code):
        keys.add(k); labels.setdefault(k, nm)
for doc in ('RECIEPTPHOTO', 'ASSETPHOTO', 'ANYSUPPORTINGDOCUMENT'):
    k = 'ASSET_OWNER.' + doc; keys.add(k)
    labels['OWNER_' + doc] = labels.get('ASSET_OWNER.' + doc) or {'RECIEPTPHOTO': 'Receipt Photo', 'ASSETPHOTO': 'Asset Photo', 'ANYSUPPORTINGDOCUMENT': 'Any Supporting Document'}[doc]; keys.add('OWNER_' + doc)
    labels[k] = {'RECIEPTPHOTO': 'Receipt Photo', 'ASSETPHOTO': 'Asset Photo', 'ANYSUPPORTINGDOCUMENT': 'Any Supporting Document'}[doc]
wf = json.load(open(root + r'\runtime\seed\asset-create-workflow.json', encoding='utf-8-sig'))
bs = wf['BusinessServices'][0] if 'BusinessServices' in wf else wf
for st in bs.get('states', []):
    if st.get('state'):
        k = 'AST_STATUS_' + st['state']; keys.add(k); labels[k] = st['state'].replace('_', ' ').capitalize()
    for a in st.get('actions', []) or []:
        A = a['action']; nice = A.replace('_', ' ').capitalize()
        for k, v in (('WF_asset-create_' + A, nice), ('WF_' + A + '_APPLICATION', nice + ' Application'), ('AST_' + A, nice)):
            keys.add(k); labels[k] = v
# label keys that live inside the MDMS master data itself (e.g. AST_LIFE_OF_ASSET)
_rx = re.compile(r'^[A-Z][A-Z0-9]*(?:[_.][A-Za-z0-9\-]+)+$')
def _walk(o):
    if isinstance(o, dict):
        for v in o.values(): _walk(v)
    elif isinstance(o, list):
        for v in o: _walk(v)
    elif isinstance(o, str) and _rx.match(o) and len(o) < 100: keys.add(o)
for sub in ('asset-service-v2', 'asset-services-masters', 'common-masters'):
    for fn in os.listdir(os.path.join(md, sub)):
        if fn.endswith('.json'):
            try: _walk(json.load(open(os.path.join(md, sub, fn), encoding='utf-8-sig')))
            except Exception: pass
# locality names: i18n key = <TENANT>_<HIERARCHY>_<boundary code> (see libraries/services/elements/Localities.js)
_bd = json.load(open(md + r'\citya\egov-location\boundary-data.json', encoding='utf-8-sig'))
def _nodes(lst):
    for n in lst or []:
        yield n
        yield from _nodes(n.get('children'))
for _tb in _bd['TenantBoundary']:
    _h = _tb['hierarchyType']['code'] if isinstance(_tb['hierarchyType'], dict) else _tb['hierarchyType']
    for _n in _nodes([_tb['boundary']]):
        if _n.get('code') and _n.get('name'):
            _k = 'PG_CITYA_' + _h + '_' + _n['code']; keys.add(_k); labels[_k] = _n['name']
keys.add('MODULE_ASSET-CREATE'); labels['MODULE_ASSET-CREATE'] = 'Asset Create'
PRE = re.compile(r'^(ACCESSCONTROL_ROLES_ROLES|TENANT_TENANTS|AST|ASSET|CORE_COMMON|CORE|CS_COMMON|CS|ES_COMMON|ES|COMMON|WF|ACTION_TEST|ACTION|CMN|SERVICEDEFS|HR|HRMS|PGR|PT|NOC|TL|BPA|WS|SW|FSM|EW|CHB|PTR|ADS|NDC|EST|WT|GC|DSS|MCOLLECT|MC|RECEIPT|BILL)_')
import importlib.util as _iu
_sp = _iu.spec_from_file_location('labels_overrides', root + r'\runtime\seed\labels-overrides.py'); _lo = _iu.module_from_spec(_sp); _sp.loader.exec_module(_lo)
OV, WF = _lo.OVERRIDES, _lo.WORD_FIXES
_sp2 = _iu.spec_from_file_location('labels_hindi', root + r'\runtime\seed\labels-hindi.py'); _hi = _iu.module_from_spec(_sp2); _sp2.loader.exec_module(_hi)
for _k in OV: keys.add(_k)
for _k in _hi.HINDI: keys.add(_k)
def _fix(t):
    return ' '.join(WF.get(w, w) for w in t.split(' '))
def lab(k):
    if k in OV: return OV[k]
    return _fix(_lab(k))
def _lab(k):
    if k in labels: return labels[k]
    for pre in ('COMMON_MASTERS_DEPARTMENT_', 'AST_', 'ASSET_'):
        if k.startswith(pre) and k[len(pre):] in names: return names[k[len(pre):]]
    if k in names: return names[k]
    x = k
    for _ in range(2): x = PRE.sub('', x)
    x = x.replace('.', ' ').replace('_', ' ').strip().lower()
    return ' '.join(w.upper() if w.upper() in ACR else w.capitalize() for w in x.split()) or k
mods = ['rainmaker-common', 'rainmaker-pg', 'rainmaker-asset']
out = [r"CREATE EXTENSION IF NOT EXISTS pgcrypto;", "DELETE FROM message WHERE createdby=1 AND tenantid='pg' AND locale='en_IN';"]
for k in sorted(keys):
    l = lab(k).replace("'", "''")
    for m in mods:
        out.append(f"INSERT INTO message(id,locale,code,message,tenantid,module,createdby) VALUES (gen_random_uuid()::text,'en_IN','{k}','{l}','pg','{m}',1) ON CONFLICT DO NOTHING;")
out.append("DELETE FROM message WHERE createdby=1 AND tenantid='pg' AND locale='hi_IN';")
for k in sorted(keys):
    l = _hi.HINDI.get(k) or lab(k)   # Hindi where written, English wording otherwise (never a raw key)
    l = l.replace("'", "''")
    for m in mods:
        out.append(f"INSERT INTO message(id,locale,code,message,tenantid,module,createdby) VALUES (gen_random_uuid()::text,'hi_IN','{k}','{l}','pg','{m}',1) ON CONFLICT DO NOTHING;")
p = root + r'\runtime\seed\localization-generated.sql'
open(p, 'w', encoding='utf-8').write('\n'.join(out))
print(len(keys), 'keys ->', len(out) - 1, 'rows', p)
