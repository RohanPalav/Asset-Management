"""Load the ASSET / ASSETV2 master data (working copy of upyog-mdms-data) into the real mdms-v2 service.
The upstream repo ships NO schema definitions, so permissive JSON schemas are generated here
(type=object + x-unique on the natural key). This is a local reconstruction, not upstream content.
Usage: python -I load-mdms-v2.py [base_url]
"""
import json, os, sys, urllib.request, urllib.error

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8288/mdms-v2"
ROOT = r"D:\SAAVI\Asset Management\runtime\mdms-data\pg"
DIRS = ["asset-services-masters", "asset-service-v2"]
SKIP_DATA = {"ASSET.DepreciationRates"}  # already seeded straight into eg_mdms_data (46 rows)
RI = {"apiId": "mdms", "ver": "1.0", "ts": 1, "msgId": "load",
      "userInfo": {"id": 72, "uuid": "8886ed01-0c24-4d80-858e-ebc9b6660901", "userName": "ASSETADMIN",
                   "tenantId": "pg.citya", "type": "EMPLOYEE", "roles": []}}


def post(path, body):
    req = urllib.request.Request(BASE + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300]


def pick_unique(items):
    for k in ("code", "id", "name"):
        if all(isinstance(i, dict) and k in i for i in items):
            vals = [str(i[k]) for i in items]
            if len(set(vals)) == len(vals):
                return [k]
    keys = [k for k in items[0] if all(k in i for i in items) and k != "active"]
    import itertools
    for n in (2, 3):
        for cand in itertools.combinations(keys, n):
            if len({tuple(str(i[k]) for k in cand) for i in items}) == len(items):
                return list(cand)
    return None


ok_s = ok_d = 0
problems = []
pending = []
for d in DIRS:
    for fn in sorted(os.listdir(os.path.join(ROOT, d))):
        if not fn.endswith(".json"):
            continue
        doc = json.load(open(os.path.join(ROOT, d, fn), encoding="utf-8-sig"))
        module = doc.get("moduleName")
        for master, items in doc.items():
            if not isinstance(items, list) or not items or not all(isinstance(i, dict) for i in items):
                continue
            seen = set(); ded = []
            for i in items:
                k = json.dumps(i, sort_keys=True)
                if k not in seen:
                    seen.add(k); ded.append(i)
            items = ded  # source has exact duplicate rows (e.g. assetSubCategory NA)
            code = f"{module}.{master}"
            uniq = pick_unique(items)
            if not uniq:
                problems.append((code, "no unique key")); continue
            schema = {"type": "object", "properties": {k: {"type": ["string", "number", "boolean", "null", "object", "array"]} for k in uniq},
                      "required": uniq, "x-unique": uniq, "additionalProperties": True}
            st, tx = post("/schema/v1/_create", {"RequestInfo": RI, "SchemaDefinition": {
                "tenantId": "pg", "code": code, "description": "local reconstruction", "definition": schema, "isActive": True}})
            if st >= 300 and "DUPLICATE" not in tx.upper() and "already" not in tx.lower():
                problems.append((code, f"schema {st} {tx[:120]}")); continue
            ok_s += 1
            if code not in SKIP_DATA:
                pending.append((code, items))
import time; time.sleep(10)  # schema writes go Kafka -> persister
for code, items in pending:
    for it in items:
        st, tx = post(f"/v2/_create/{code}", {"RequestInfo": RI, "Mdms": {
            "tenantId": "pg", "schemaCode": code, "data": it, "isActive": True}})
        if st < 300:
            ok_d += 1
        elif "DUPLICATE" not in tx.upper() and "already" not in tx.lower():
            problems.append((code, f"data {st} {tx[:120]}")); break
print("schemas ok:", ok_s, " records ok:", ok_d)
for p in problems[:25]:
    print("PROBLEM", p)
