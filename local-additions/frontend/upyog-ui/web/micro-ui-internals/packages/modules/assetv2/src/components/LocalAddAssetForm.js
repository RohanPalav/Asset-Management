// LOCAL ADDITION (not part of upstream UPYOG).
// Re-organised "Add Asset" form: eight clearly separated steps, mandatory (*) / (Optional) markers on every field,
// per-step validation, a review step and one submit. It replaces the look of upstream pageComponents/AssetAllDetails.js
// (that file is unchanged; the local Vite wrapper serves this component in its place - see vite.config.local.mjs,
// plugin "local-asset-form-v2").
//
// What is deliberately NOT changed: the data shape handed to the stock mapper `Assetdata()` (asset / assetDetails / address /
// documents), the MDMS masters that drive the dropdowns, the create API, and the asset-create workflow (INITIATE ->
// verifier -> approver). The submit goes through the same useAssetCreateAPI mutation as before.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Dropdown, TextInput, Toast, InfoBannerIcon, LocationIcon } from "@nudmcdgnpm/digit-ui-react-components";
import exifr from "exifr";
import { MarkOnMap } from "@nudmcdgnpm/upyog-ui-module-gis";

const PRIMARY = "#5a1166";
const todayStr = () => new Date().toISOString().slice(0, 10);
const inr = (n) => (n === "" || n == null || isNaN(Number(n)) ? "" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(n)));
const cleanMoney = (v) => {
  let s = String(v).replace(/[^0-9.]/g, "");
  const p = s.split(".");
  if (p.length > 2) s = p[0] + "." + p.slice(1).join("");
  const q = s.split(".");
  if (q[1] && q[1].length > 2) s = q[0] + "." + q[1].slice(0, 2);
  return s.slice(0, 15);
};
const fmtDate = (d) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split("-").reverse().join("-") : d || "");
const TEXT_RE = /^[A-Za-z0-9 ,.\-/&()#'’]+$/;
const FY_NOW = () => {
  const d = new Date();
  const s = d.getMonth() + 1 >= 4 ? d.getFullYear() : d.getFullYear() - 1;
  return `${s}-${String(s + 1).slice(-2)}`;
};
// Service categories: which MDMS "Service" fields make sense for which sub category (same rule as the earlier local patch)
const SVC = {
  roadType: ["ROAD_INFRASTRUCTURE"], numOfFootpath: ["ROAD_INFRASTRUCTURE"], numOfPedastrianCross: ["ROAD_INFRASTRUCTURE"],
  numOfBusStop: ["ROAD_INFRASTRUCTURE"], numOfMetroStation: ["ROAD_INFRASTRUCTURE"], lengthOfCycletrack: ["ROAD_INFRASTRUCTURE"],
  protectionLength: ["ROAD_INFRASTRUCTURE"],
  totalLength: ["ROAD_INFRASTRUCTURE", "DRAINS_INCLUDING_UNDERGROUND_DRAINS_DETAILS", "WATER_WORK_DISTRIBUTION", "IRRIGATION"],
  drainageLength: ["ROAD_INFRASTRUCTURE", "DRAINS_INCLUDING_UNDERGROUND_DRAINS_DETAILS"],
};
const MAINT_KEYS = ["lastMaintainence", "nextMaintainence"]; // shown in section 6 instead
const NO_COST_MODES = ["DONATED", "GIFTED"]; // stock rule: cost fields are disabled for these modes
const CONDITIONS = [
  { code: "GOOD", i18nKey: "AST_F_COND_GOOD", en: "Good" },
  { code: "FAIR", i18nKey: "AST_F_COND_FAIR", en: "Fair" },
  { code: "POOR", i18nKey: "AST_F_COND_POOR", en: "Poor" },
  { code: "UNDER_REPAIR", i18nKey: "AST_F_COND_REPAIR", en: "Under repair" },
  { code: "NOT_WORKING", i18nKey: "AST_F_COND_NOTWORKING", en: "Not working" },
];
const CSS = `
.ast2{width:100%;min-width:0;overflow-x:hidden;max-width:1100px;margin:0 auto;padding:0 8px 40px;font-family:Roboto,sans-serif;color:#0b0c0c}
.ast2 *{box-sizing:border-box}
.ast2-grid>*,.ast2-card,.ast2-steps{min-width:0;max-width:100%}
.ast2 input,.ast2 textarea,.ast2 .select,.ast2 .select-active,.ast2 .employee-select-wrap{max-width:100%}
.ast2-note{margin:6px 0 14px;font-size:14px;color:#505a5f}
.ast2-note b{color:#d4351c}
.ast2-steps{display:flex;align-items:stretch;gap:4px;margin:0 0 18px;padding:0;list-style:none;overflow-x:auto}
.ast2-steps>li{flex:1 1 0;min-width:92px;display:flex;margin:0;padding:0}
.ast2-step{flex:1 1 auto;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;text-align:center;cursor:pointer;padding:8px 4px 6px;border-bottom:4px solid #d6d5d4;font-size:12px;line-height:1.25;color:#505a5f;background:none;border-top:0;border-left:0;border-right:0}
.ast2-step .n{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;background:#d6d5d4;color:#0b0c0c;font-weight:700;margin-bottom:4px}
.ast2-step.cur{border-bottom-color:${PRIMARY};color:${PRIMARY};font-weight:700}
.ast2-step.cur .n{background:${PRIMARY};color:#fff}
.ast2-step.done .n{background:#00703c;color:#fff}
.ast2-step.done{border-bottom-color:#00703c}
.ast2-step.dis{cursor:not-allowed;opacity:.6}
.ast2-card{background:#fff;border:1px solid #d6d5d4;border-radius:8px;padding:20px;margin-bottom:18px}
.ast2-h{font-family:"Roboto Condensed",Roboto,sans-serif;font-size:22px;font-weight:700;color:#1f1b2d;margin:0 0 4px}
.ast2-sub{font-size:14px;color:#505a5f;margin:0 0 16px}
.ast2-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px 22px}
.ast2-full{grid-column:1/-1}
.ast2-lbl{display:block;font-size:16px;font-weight:600;margin-bottom:6px;color:#0b0c0c}
.ast2-req{color:#d4351c;font-weight:700}
.ast2-opt{color:#505a5f;font-weight:400;font-size:14px}
.ast2-help{font-size:13px;color:#505a5f;margin-top:4px}
.ast2-err{font-size:13px;color:#d4351c;margin-top:4px;font-weight:500}
.ast2-fld.bad input,.ast2-fld.bad .select,.ast2-fld.bad .employee-select-wrap{border-color:#d4351c !important}
.ast2-fld input,.ast2-fld textarea{width:100% !important;max-width:100% !important}
.ast2-fld textarea{min-height:84px;border:1px solid #505a5f;padding:8px;font-family:inherit;font-size:16px}
.ast2-ro input{background:#eee !important;color:#0b0c0c}
.ast2-money{position:relative}
.ast2-money span{position:absolute;left:12px;top:9px;color:#505a5f;z-index:1}
.ast2-money input{padding-left:28px !important}
.ast2-btn{background:${PRIMARY};color:#fff;border:1px solid ${PRIMARY};height:40px;padding:0 22px;font-size:16px;font-weight:500;cursor:pointer;min-width:120px}
.ast2-btn.sec{background:#fff;color:${PRIMARY}}
.ast2-btn:disabled{opacity:.5;cursor:not-allowed}
.ast2-btn.sm{height:32px;min-width:0;padding:0 14px;font-size:14px}
.ast2-nav{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:6px}
.ast2-nav .grp{display:flex;gap:10px;flex-wrap:wrap}
.ast2-banner{background:#f2f2f9;border-left:5px solid ${PRIMARY};padding:10px 14px;margin:0 0 14px;font-size:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.ast2-sec{border:1px solid #d6d5d4;border-radius:6px;margin-bottom:12px}
.ast2-sec>.hd{display:flex;justify-content:space-between;align-items:center;background:#f2f2f9;padding:8px 12px;font-weight:700}
.ast2-sec dl{margin:0;padding:8px 12px;display:grid;grid-template-columns:minmax(120px,38%) 1fr;gap:6px 14px;font-size:15px}
.ast2-sec dt{color:#505a5f}.ast2-sec dd{margin:0;word-break:break-word}
.ast2-bad{background:#fdf0ee;border:1px solid #d4351c;padding:10px 14px;margin-bottom:14px;font-size:14px}
.ast2-bad a{color:#d4351c;text-decoration:underline;cursor:pointer;display:block;margin:2px 0}
.ast2-doc{border:1px dashed #b1b4b6;border-radius:6px;padding:12px;margin-bottom:12px}
.ast2-file{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:14px;padding:4px 0;border-bottom:1px solid #eee}
.ast2-file button{background:none;border:0;color:#d4351c;cursor:pointer;font-size:14px}
.ast2-i{display:inline-block;vertical-align:middle;margin-left:6px}
@media (max-width:760px){.ast2-grid{grid-template-columns:1fr}.ast2-steps>li{min-width:64px}.ast2-step{font-size:0}.ast2-step .n{font-size:13px;margin:0}.ast2-steps>li.cur{min-width:120px}.ast2-step.cur{font-size:11px}.ast2-card{padding:14px}.ast2-sec dl{grid-template-columns:1fr}}
`;

const Lbl = ({ text, req, help, optText }) => (
  <label className="ast2-lbl">
    {text}
    {req ? <span className="ast2-req"> *</span> : <span className="ast2-opt"> ({optText})</span>}
    {help ? (
      <span className="tooltip ast2-i">
        <InfoBannerIcon />
        <span className="tooltiptext" style={{ whiteSpace: "pre-wrap", fontSize: "small", width: 260 }}>{help}</span>
      </span>
    ) : null}
  </label>
);
const Fld = ({ k, err, onTouch, optText, label, req, help, hint, full, ro, children }) => (
  <div className={`ast2-fld${full ? " ast2-full" : ""}${err ? " bad" : ""}${ro ? " ast2-ro" : ""}`} onBlur={onTouch} data-k={k}>
    <Lbl text={label} req={req} help={help} optText={optText} />
    {children}
    {hint && !err ? <div className="ast2-help">{hint}</div> : null}
    {err ? <div className="ast2-err">{err}</div> : null}
  </div>
);

const LocalAddAssetForm = ({ t, onFinalSubmit, onSelect, config }) => {
  const T = (k, en) => {
    const v = t(k);
    return v && v !== k ? v : en;
  };
  const tenantId = Digit.ULBService.getCurrentTenantId();
  const stateId = Digit.ULBService.getStateId();
  const userUuid = Digit.UserService.getUser()?.info?.uuid || "u";
  const draftKey = `astv2.addAsset.draft.${tenantId}.${userUuid}`;
  const idKey = `astv2.addAsset.reservedId.${tenantId}`;
  const rootRef = useRef(null);
  const allCities = Digit.Hooks.asset.useTenants();
  const city = useMemo(() => {
    const c = (allCities || []).find((x) => x.code === tenantId);
    return c || { code: tenantId, name: T("TENANT_TENANTS_" + String(tenantId).replace(".", "_").toUpperCase(), tenantId) };
  }, [allCities, tenantId]);

  /* ---------------- master data (same MDMS sources as the stock form) ---------------- */
  const mdms = (module, name, select) => Digit.Hooks.useEnabledMDMS(stateId, module, [{ name }], { select: (d) => select(d?.[module]?.[name]) }).data;
  const activeOnly = (a) => (Array.isArray(a) ? a.filter((x) => x.active === true) : []);
  const parents = mdms("ASSETV2", "assetParentCategory", activeOnly);
  const categories = mdms("ASSETV2", "assetCategory", (a) => (Array.isArray(a) ? a : []));
  const classifications = mdms("ASSETV2", "assetClassification", activeOnly);
  const finances = mdms("ASSETV2", "SourceFinance", activeOnly);
  const years = mdms("ASSETV2", "FinancialYear", (a) => (Array.isArray(a) ? a : []));
  const depts = mdms("common-masters", "Department", activeOnly);
  const fieldRules = mdms("ASSETV2", "AssetParentCategoryFields", (a) => (Array.isArray(a) ? a : []));
  const cycles = mdms("ASSET", "AssetMaintenanceCycle", activeOnly);
  const { data: documentData } = Digit.Hooks.asset.useAssetDocumentsMDMS(stateId, "ASSET", "Documents");

  useEffect(() => {
    console.info("[add-asset] masters", { parents: parents?.length, categories: categories?.length, depts: depts?.length, years: years?.length, rules: fieldRules?.length, finances: finances?.length, tenantId, stateId });
  }, [parents, categories, depts, years, fieldRules, finances]);
  const parentOpts = (parents || []).map((p) => ({ ...p, i18nKey: p.name, value: p.name }));
  const modeOpts = useMemo(() => {
    const common = (fieldRules || []).find((c) => c.assetParentCategory === "COMMON");
    return common?.fields?.find((x) => x.name === "modeOfPossessionOrAcquisition")?.options || [];
  }, [fieldRules]);
  const methodOpts = useMemo(() => {
    const common = (fieldRules || []).find((c) => c.assetParentCategory === "COMMON");
    return common?.fields?.find((x) => x.name === "depriciationMethod")?.options || [];
  }, [fieldRules]);
  const yearOpts = (years || []).map((y) => ({ i18nKey: y.code, code: y.code, value: y.name }));
  const deptOpts = (depts || []).map((d) => ({ i18nKey: `COMMON_MASTERS_DEPARTMENT_${d.code}`, code: d.code, value: d.name }));
  const financeOpts = (finances || []).map((x) => ({ i18nKey: `AST_${x.code}`, code: x.code, value: x.name }));
  const cycleOpts = (cycles || []).map((x) => ({ i18nKey: x.name, code: x.code, value: x.name }));
  const condOpts = CONDITIONS.map((c) => ({ ...c, value: c.en, i18nKey: c.i18nKey }));

  /* ---------------- form state ---------------- */
  const [step, setStep] = useState(0);
  const [maxStep, setMaxStep] = useState(0);
  const [showStep, setShowStep] = useState({});
  const [touched, setTouched] = useState({});
  const [toast, setToast] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState({});
  const [showMap, setShowMap] = useState(false);
  const [draftInfo, setDraftInfo] = useState(null);
  const [tree, setTree] = useState([]); // wards with their localities
  const [f, setF] = useState({
    name: "", parent: null, sub: null, dept: null, fy: null, desc: "", assetNo: "",
    ward: null, locality: null, line1: "", line2: "", plot: "", pincode: "", lat: "", lng: "", geometry: null,
    mode: null, acqDate: "", cost: "", source: null, poNo: "", vendor: "", invNo: "", invDate: "",
    bookValue: "", marketValue: "", circleRate: "", depRate: "", depMethod: null, life: "",
    ad: {}, cond: null, lastM: "", nextM: "", freq: null, remarks: "", docs: [],
  });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const setAd = (k, v) => setF((p) => ({ ...p, ad: { ...p.ad, [k]: v } }));

  // financial year: pre-select the current one
  useEffect(() => {
    if (!f.fy && yearOpts.length) set("fy", yearOpts.find((y) => y.code === FY_NOW()) || yearOpts[0]);
  }, [years]);

  // reserve the asset id once (cached for this browser session until the asset is submitted)
  useEffect(() => {
    if (f.assetNo || !tenantId) return;
    const cached = sessionStorage.getItem(idKey);
    if (cached) return set("assetNo", cached);
    const token = Digit.UserService.getUser()?.access_token;
    fetch("/egov-idgen/id/_generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "auth-token": token },
      body: JSON.stringify({
        RequestInfo: { apiId: "Rainmaker", ver: "1.0", ts: Date.now(), authToken: token, msgId: "assetid|en_IN" },
        idRequests: [{ idName: "asset.applicationNo", tenantId, format: "PG-[CITY.CODE]-[cy:yyyy]-A-[SEQ_EG_ASSET_ID]" }],
      }),
    })
      .then((r) => r.json())
      .then((j) => {
        const id = j?.idResponses?.[0]?.id;
        if (id) {
          sessionStorage.setItem(idKey, id);
          set("assetNo", id);
        }
      })
      .catch(() => {});
  }, [tenantId, f.assetNo]);
  const letter = (f.parent?.code || "").trim().charAt(0);
  const assetIdShown = f.assetNo ? (letter ? f.assetNo.replace("A", letter) : f.assetNo.replace("-A-", "-?-")) : "";

  // wards -> localities from the location service (ward = "Block" level of the revenue hierarchy)
  useEffect(() => {
    if (!tenantId) return;
    const token = Digit.UserService.getUser()?.access_token;
    fetch(`/egov-location/location/v11/boundarys/_search?tenantId=${tenantId}&hierarchyTypeCode=REVENUE`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "auth-token": token },
      body: JSON.stringify({ RequestInfo: { apiId: "Rainmaker", ver: "1.0", ts: Date.now(), authToken: token, msgId: "ward|en_IN" } }),
    })
      .then((r) => r.json())
      .then((j) => {
        const wards = [];
        const pre = String(tenantId).replace(".", "_").toUpperCase() + "_REVENUE_";
        const walk = (n) => {
          if (!n) return;
          if (n.label === "Block") wards.push({ code: n.code, i18nKey: pre + n.code, value: n.name, localities: (n.children || []).map((l) => ({ code: l.code, i18nKey: pre + l.code, value: l.name, area: l.area, pincode: Array.isArray(l.pincode) ? l.pincode[0] : l.pincode })) });
          (n.children || []).forEach(walk);
        };
        (j?.TenantBoundary?.[0]?.boundary || []).forEach(walk);
        setTree(wards);
      })
      .catch((e) => console.warn("[add-asset] could not load wards", e));
  }, [tenantId]);

  /* ---------------- dynamic (category specific) fields from MDMS ---------------- */
  const dyn = useMemo(() => {
    if (!f.parent?.code || !Array.isArray(fieldRules)) return [];
    let rows = fieldRules
      .filter((c) => c.assetParentCategory === f.parent.code)
      .flatMap((c) => c.fields || [])
      .filter((x) => x.active === true && x.isNeeded !== false);
    if (f.parent.code === "SERVICE") rows = rows.filter((x) => !SVC[x.name] || SVC[x.name].includes(f.sub?.code));
    const seen = new Set();
    return rows.filter((x) => (seen.has(x.name) ? false : (seen.add(x.name), true)));
  }, [fieldRules, f.parent?.code, f.sub?.code]);
  const physFields = dyn.filter((x) => x.group !== "acquistionDetails" && !MAINT_KEYS.includes(x.name));
  const acqExtra = dyn.filter((x) => x.group === "acquistionDetails" && x.name !== "acquistionDate"); // "Date of Acquisition" already covers acquistionDate
  const isVisible = (row) => {
    if (!row.conditionalField) return true;
    const { dependsOn, showWhen } = row.conditionalField;
    return f.ad[dependsOn]?.code === showWhen;
  };

  const subOpts = (categories || [])
    .filter((c) => c.assetParentCategory === f.parent?.code)
    .map((c) => ({ i18nKey: c.name, code: c.code, value: c.name }));
  const modeCode = f.mode?.code;
  const costApplicable = !NO_COST_MODES.includes(modeCode);
  const showOrder = !!modeCode && !["DONATED", "GIFTED", "INHERITED", "TRANSFERRED"].includes(modeCode);
  const showInvoice = ["PURCHASE", "ACQUIRED THROUGH EXCHANGE", "OTHER"].includes(modeCode);
  const isLandBldg = ["LAND", "BUILDING"].includes(f.parent?.code);

  const onParent = (p) => {
    const rate = p?.depriciationRate && !isNaN(Number(p.depriciationRate)) ? String(p.depriciationRate) : "";
    const meth = p?.depriciationMethod && p.depriciationMethod !== "undefined" ? (methodOpts.find((m) => m.code === p.depriciationMethod) || { code: p.depriciationMethod, i18nKey: p.depriciationMethod, value: p.depriciationMethod }) : null;
    setF((s) => ({ ...s, parent: p, sub: null, ad: {}, depRate: rate, depMethod: meth }));
  };

  /* ---------------- documents ---------------- */
  const docSlots = useMemo(() => {
    const list = (documentData?.ASSET?.Documents || []).filter((d) => d.active !== false);
    const m = modeCode;
    const p = f.parent?.code;
    return list
      .map((d) => {
        let visible = true;
        let required = false;
        let hint = "";
        if (d.code === "OWNER.ASSETPHOTO") hint = T("AST_F_DOC_PHOTO_HINT", "Recommended. A photo taken with location switched on also records where the asset is.");
        else if (d.code === "OWNER.RECIEPTPHOTO") {
          visible = ["PURCHASE", "ACQUIRED THROUGH EXCHANGE", "OTHER"].includes(m);
          required = m === "PURCHASE" && d.required === true;
          hint = T("AST_F_DOC_INVOICE_HINT", "Needed when the asset was purchased: the bill or invoice from the seller.");
        } else if (d.code === "OWNER.WORKORDER") {
          visible = ["PURCHASE", "CONSTRUCTED", "GOVERNMENT_GRANT"].includes(m);
          hint = T("AST_F_DOC_WORK_HINT", "Work order, or completion certificate for constructed assets.");
        } else if (d.code === "OWNER.OWNERSHIPDOC") {
          visible = ["LAND", "BUILDING"].includes(p) || ["INHERITED", "TRANSFERRED", "DONATED", "GIFTED", "LEASED"].includes(m);
          hint = T("AST_F_DOC_OWN_HINT", "Sale deed, gift deed, transfer order or lease agreement.");
        } else hint = T("AST_F_DOC_OTHER_HINT", "Anything else that supports this record.");
        return { ...d, visible, required, hint };
      })
      .filter((d) => d.visible);
  }, [documentData, modeCode, f.parent?.code]);

  const uploadFiles = async (code, files) => {
    for (const file of Array.from(files || [])) {
      if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) {
        setToast({ error: true, label: T("AST_F_ERR_FILETYPE", "Only PDF, JPG or PNG files can be uploaded.") });
        continue;
      }
      if (file.size >= 5242880) {
        setToast({ error: true, label: T("CS_MAXIMUM_UPLOAD_SIZE_EXCEEDED", "File is larger than 5 MB.") });
        continue;
      }
      setUploading((u) => ({ ...u, [code]: (u[code] || 0) + 1 }));
      try {
        let gps = { latitude: null, longitude: null };
        if (/\.(jpe?g|png)$/i.test(file.name)) {
          try {
            const g = await exifr.gps(file);
            if (g?.latitude && g?.longitude) gps = g;
          } catch (e) {}
        }
        const res = await Digit.UploadServices.Filestorage("ASSETV2", file, stateId);
        const id = res?.data?.files?.[0]?.fileStoreId;
        if (id) setF((p) => ({ ...p, docs: [...p.docs, { documentType: code, fileStoreId: id, documentUid: id, latitude: gps.latitude, longitude: gps.longitude, name: file.name }] }));
        else setToast({ error: true, label: T("CS_FILE_UPLOAD_ERROR", "File upload failed.") });
      } catch (e) {
        setToast({ error: true, label: T("CS_FILE_UPLOAD_ERROR", "File upload failed.") });
      } finally {
        setUploading((u) => ({ ...u, [code]: Math.max(0, (u[code] || 1) - 1) }));
      }
    }
  };
  const anyUploading = Object.values(uploading).some((n) => n > 0);

  /* ---------------- validation (only what applies to the chosen category / acquisition mode) ---------------- */
  const errors = useMemo(() => {
    const out = [];
    const add = (k, stepNo, msg) => out.push({ k, step: stepNo, msg });
    const REQ = T("AST_F_ERR_REQUIRED", "This field is required.");
    const num = (v) => v !== "" && v != null && !isNaN(Number(v));
    // 1 basic
    if (!f.name.trim()) add("name", 0, REQ);
    else if (f.name.trim().length < 3) add("name", 0, T("AST_F_ERR_NAME_SHORT", "Enter at least 3 characters."));
    else if (!TEXT_RE.test(f.name.trim())) add("name", 0, T("AST_F_ERR_TEXT", "Use only letters, numbers, spaces and , . - / & ( ) #"));
    if (!f.parent) add("parent", 0, REQ);
    if (!f.sub) add("sub", 0, REQ);
    if (!f.dept) add("dept", 0, REQ);
    if (!f.assetNo) add("assetId", 0, T("AST_F_ERR_ID_WAIT", "The Asset ID is still being generated. Please wait a moment."));
    if (!f.fy) add("fy", 0, REQ);
    if (f.desc.length > 500) add("desc", 0, T("AST_F_ERR_MAX500", "Use at most 500 characters."));
    // 2 location
    if (!f.ward) add("ward", 1, REQ);
    if (!f.locality) add("locality", 1, REQ);
    if (!f.line1.trim()) add("line1", 1, REQ);
    else if (f.line1.length > 200) add("line1", 1, T("AST_F_ERR_MAX200", "Use at most 200 characters."));
    if (f.line2.length > 200) add("line2", 1, T("AST_F_ERR_MAX200", "Use at most 200 characters."));
    if (f.plot.length > 50) add("plot", 1, T("AST_F_ERR_MAX50", "Use at most 50 characters."));
    if (!f.pincode) add("pincode", 1, REQ);
    else if (!/^[1-9][0-9]{5}$/.test(f.pincode)) add("pincode", 1, T("AST_F_ERR_PIN", "Enter a valid 6-digit pincode."));
    const hasLat = f.lat !== "", hasLng = f.lng !== "";
    if (hasLat && !(num(f.lat) && Math.abs(Number(f.lat)) <= 90)) add("lat", 1, T("AST_F_ERR_LAT", "Latitude must be a number between -90 and 90."));
    if (hasLng && !(num(f.lng) && Math.abs(Number(f.lng)) <= 180)) add("lng", 1, T("AST_F_ERR_LNG", "Longitude must be a number between -180 and 180."));
    if (hasLat && !hasLng) add("lng", 1, T("AST_F_ERR_LATLNG", "Enter both latitude and longitude, or leave both empty."));
    if (hasLng && !hasLat) add("lat", 1, T("AST_F_ERR_LATLNG", "Enter both latitude and longitude, or leave both empty."));
    // 3 acquisition
    if (!f.mode) add("mode", 2, REQ);
    if (!f.acqDate) add("acqDate", 2, REQ);
    else if (f.acqDate > todayStr()) add("acqDate", 2, T("AST_F_ERR_FUTURE", "The date cannot be in the future."));
    if (costApplicable) {
      if (!num(f.cost)) add("cost", 2, REQ);
      else if (Number(f.cost) <= 0) add("cost", 2, T("AST_F_ERR_POS", "Enter an amount greater than zero."));
    }
    if (!f.source) add("source", 2, REQ);
    if (showOrder && f.poNo && !/^[A-Za-z0-9/\- ]+$/.test(f.poNo)) add("poNo", 2, T("AST_F_ERR_ALNUM", "Use only letters, numbers, / and -."));
    if (showOrder && f.vendor && !TEXT_RE.test(f.vendor)) add("vendor", 2, T("AST_F_ERR_TEXT", "Use only letters, numbers, spaces and , . - / & ( ) #"));
    if (showInvoice && f.invNo && !/^[A-Za-z0-9/\- ]+$/.test(f.invNo)) add("invNo", 2, T("AST_F_ERR_ALNUM", "Use only letters, numbers, / and -."));
    if (showInvoice && f.invDate && f.invDate > todayStr()) add("invDate", 2, T("AST_F_ERR_FUTURE", "The date cannot be in the future."));
    if (isLandBldg)
      acqExtra.forEach((row) => {
        if (row.type === "date" && f.ad[row.name] && f.ad[row.name] > todayStr()) add("ad_" + row.name, 2, T("AST_F_ERR_FUTURE", "The date cannot be in the future."));
      });
    // 4 financial
    if (f.bookValue !== "" && !num(f.bookValue)) add("bookValue", 3, T("AST_F_ERR_NUM", "Enter a valid amount."));
    if (f.marketValue !== "" && !num(f.marketValue)) add("marketValue", 3, T("AST_F_ERR_NUM", "Enter a valid amount."));
    if (f.circleRate !== "" && !num(f.circleRate)) add("circleRate", 3, T("AST_F_ERR_NUM", "Enter a valid amount."));
    if (f.depRate !== "" && !(num(f.depRate) && Number(f.depRate) >= 0 && Number(f.depRate) <= 100)) add("depRate", 3, T("AST_F_ERR_PCT", "Enter a percentage between 0 and 100."));
    if (f.life !== "" && !(/^\d+$/.test(String(f.life)) && Number(f.life) >= 1 && Number(f.life) <= 200)) add("life", 3, T("AST_F_ERR_LIFE", "Enter a whole number of years (1 to 200)."));
    // 5 physical (mandatory only where the existing MDMS rules say so)
    physFields.filter(isVisible).forEach((row) => {
      const v = f.ad[row.name];
      const key = "ad_" + row.name;
      const empty = row.type === "dropdown" ? !v?.code : v === "" || v == null;
      if (row.isMandatory && empty) return add(key, 4, REQ);
      if (empty) return;
      if (row.type === "num") {
        if (!num(v) || Number(v) < 0) add(key, 4, T("AST_F_ERR_NONNEG", "Enter a number, zero or more."));
        else if (row.name === "yearOfCommencement" && !(/^\d{4}$/.test(String(v)) && Number(v) >= 1900 && Number(v) <= new Date().getFullYear())) add(key, 4, T("AST_F_ERR_YEAR", "Enter a valid 4-digit year."));
      } else if (row.type === "text" || row.type === "textArea") {
        if (String(v).length > 200) add(key, 4, T("AST_F_ERR_MAX200", "Use at most 200 characters."));
        else if (!TEXT_RE.test(String(v).trim())) add(key, 4, T("AST_F_ERR_TEXT", "Use only letters, numbers, spaces and , . - / & ( ) #"));
      } else if (row.type === "date" && v > todayStr() && row.name !== "leaseEndDate") add(key, 4, T("AST_F_ERR_FUTURE", "The date cannot be in the future."));
    });
    // 6 maintenance
    if (!f.cond) add("cond", 5, REQ);
    if (f.lastM && f.lastM > todayStr()) add("lastM", 5, T("AST_F_ERR_FUTURE", "The date cannot be in the future."));
    if (f.nextM && f.lastM && f.nextM < f.lastM) add("nextM", 5, T("AST_F_ERR_NEXT", "The next date cannot be before the last maintenance date."));
    if (f.remarks.length > 500) add("remarks", 5, T("AST_F_ERR_MAX500", "Use at most 500 characters."));
    // 7 documents
    docSlots.filter((d) => d.required).forEach((d) => {
      if (!f.docs.some((x) => x.documentType === d.code)) add("doc_" + d.code, 6, T("AST_F_ERR_DOC", "Please upload this document."));
    });
    return out;
  }, [f, docSlots, physFields.length, acqExtra.length, modeCode]);
  const errMap = {};
  errors.forEach((e) => {
    if (!errMap[e.k]) errMap[e.k] = e;
  });
  const stepErrCount = (s) => errors.filter((e) => e.step === s).length;
  const shown = (k, s) => (showStep[s] || touched[k] || showStep.all) && errMap[k] ? errMap[k].msg : null;

  const STEPS = [
    ["AST_F_S1", "Basic Information"],
    ["AST_F_S2", "Location Details"],
    ["AST_F_S3", "Acquisition Details"],
    ["AST_F_S4", "Financial Details"],
    ["AST_F_S5", "Physical Characteristics"],
    ["AST_F_S6", "Maintenance Information"],
    ["AST_F_S7", "Documents and Images"],
    ["AST_F_S8", "Review and Submit"],
  ];
  const SUBS = [
    "Start with the name, the type of asset and the department that owns it.",
    "Say where the asset is located.",
    "How and when did the municipality get this asset?",
    "Cost and value of the asset. The cost you entered earlier is filled in here.",
    "Details that depend on the type of asset you chose.",
    "Current condition and maintenance schedule.",
    "Upload bills, photographs and other papers. PDF, JPG or PNG, up to 5 MB each.",
    "Check everything below. Use Edit to change a section, then submit for approval.",
  ];

  const goto = (s) => {
    setStep(s);
    setMaxStep((m) => Math.max(m, s));
    setTimeout(() => rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  };
  const next = () => {
    setShowStep((s) => ({ ...s, [step]: true }));
    if (anyUploading) return setToast({ warning: true, label: T("AST_F_WAIT_UPLOAD", "Please wait for the upload to finish.") });
    if (stepErrCount(step) > 0) {
      setToast({ error: true, label: T("AST_F_FIX_ERRORS", "Please correct the highlighted fields.") });
      setTimeout(() => rootRef.current?.querySelector(".ast2-fld.bad")?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
      return;
    }
    goto(step + 1);
  };

  /* ---------------- draft (this browser only: the backend has no draft state) ---------------- */
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey) || "null");
      if (d?.f) setDraftInfo(d);
    } catch (e) {}
  }, []);
  const saveDraft = () => {
    try {
      localStorage.setItem(draftKey, JSON.stringify({ f, step, savedAt: Date.now() }));
      setDraftInfo({ f, step, savedAt: Date.now(), justSaved: true });
      setToast({ label: T("AST_F_DRAFT_SAVED", "Draft saved on this computer.") });
    } catch (e) {
      setToast({ error: true, label: T("AST_F_DRAFT_FAIL", "Could not save the draft.") });
    }
  };
  const restoreDraft = () => {
    setF((p) => ({ ...p, ...draftInfo.f, assetNo: draftInfo.f.assetNo || p.assetNo }));
    setStep(draftInfo.step || 0);
    setMaxStep(7);
    setDraftInfo(null);
  };
  const discardDraft = () => {
    localStorage.removeItem(draftKey);
    setDraftInfo(null);
  };

  /* ---------------- submit: build the same data shape the stock form handed to Assetdata() ---------------- */
  const buildAllData = () => {
    const cls = (classifications || []).find((c) => c.code === f.parent?.assetClassification);
    const cost = costApplicable ? f.cost : "0";
    const bv = f.bookValue !== "" ? Number(f.bookValue) : Number(cost);
    const ad = {};
    physFields.filter(isVisible).forEach((row) => {
      const v = f.ad[row.name];
      if (v !== "" && v != null && !(row.type === "dropdown" && !v?.code)) ad[row.name] = v;
    });
    if (isLandBldg)
      acqExtra.filter(isVisible).forEach((row) => {
        const v = f.ad[row.name];
        if (v) ad[row.name] = v;
      });
    if (isLandBldg) ad.acquistionDate = f.acqDate;
    if (modeCode === "CONSTRUCTED") ad.dateOfConstruction = f.acqDate;
    const assetDetails = {
      ...ad,
      assetParentCategory: f.parent.code,
      assetId: assetIdShown,
      reservedAssetNo: f.assetNo,
      modeOfPossessionOrAcquisition: f.mode,
      purchaseDate: f.acqDate,
      purchaseOrderNumber: showOrder ? f.poNo : "",
      invoiceDate: showInvoice ? f.invDate : "",
      invoiceNumber: showInvoice ? f.invNo : "",
      purchaseCost: cost,
      acquisitionCost: cost,
      bookValue: bv,
      originalBookValue: Number(cost),
      lifeOfAsset: f.life,
      depriciationRate: f.depRate,
      depriciationMethod: f.depMethod || "",
      marketRateEvaluation: f.marketValue,
      location: f.lat !== "" && f.lng !== "" ? `${f.lat}, ${f.lng}` : "",
      ward: f.ward ? { code: f.ward.code, name: f.ward.value } : undefined,
      assetCondition: f.cond,
      lastMaintainence: f.lastM,
      nextMaintainence: f.nextM,
      maintenanceFrequency: f.freq || "",
      maintenanceRemarks: f.remarks,
      geometry: f.geometry || null,
    };
    if (showOrder && f.vendor) assetDetails.vendorName = f.vendor;
    if (isLandBldg && f.circleRate !== "") assetDetails.marketRateCircle = f.circleRate;
    if (f.ad.area != null && f.parent.code !== "LAND") assetDetails.area = f.ad.area;
    const visibleCodes = docSlots.map((d) => d.code);
    return {
      asset: {
        financialYear: f.fy,
        sourceOfFinance: f.source,
        assetclassification: cls ? { code: cls.code, i18nKey: cls.name, value: cls.name } : undefined,
        assetsubtype: f.sub,
        assettype: f.parent,
        BookPagereference: "",
        AssetName: f.name.trim(),
        Assetdescription: f.desc.trim(),
        Department: f.dept,
      },
      assetDetails,
      address: {
        city,
        locality: { code: f.locality.code, area: f.locality.area, i18nKey: f.locality.i18nKey, label: f.locality.value },
        addressLineOne: f.line1.trim(),
        addressLineTwo: f.line2.trim(),
        plotNumber: f.plot.trim(),
        pincode: f.pincode,
        latitude: f.lat !== "" ? Number(f.lat) : undefined,
        longitude: f.lng !== "" ? Number(f.lng) : undefined,
      },
      documents: {
        documents: f.docs
          .filter((d) => visibleCodes.includes(d.documentType))
          .map(({ documentType, fileStoreId, documentUid, latitude, longitude }) => ({ documentType, fileStoreId, documentUid, latitude, longitude })),
      },
    };
  };
  const submit = () => {
    setShowStep({ all: true });
    if (errors.length) {
      const first = errors[0].step;
      setToast({ error: true, label: T("AST_F_FIX_ERRORS", "Please correct the highlighted fields.") });
      return goto(first);
    }
    if (anyUploading) return setToast({ warning: true, label: T("AST_F_WAIT_UPLOAD", "Please wait for the upload to finish.") });
    const data = buildAllData();
    setSubmitting(true);
    const cb = {
      onSuccess: () => {
        sessionStorage.removeItem(idKey);
        localStorage.removeItem(draftKey);
      },
      onError: (e) => {
        setSubmitting(false);
        const m = e?.response?.data?.Errors?.[0]?.message || e?.message;
        setToast({ error: true, label: m ? String(m) : T("AST_F_SUBMIT_FAIL", "The asset could not be submitted. Please try again.") });
      },
    };
    if (onFinalSubmit) onFinalSubmit(data, cb);
    else onSelect(config?.key, data, false); // fallback: stock two-step flow (review page, then submit)
  };

  /* ---------------- small UI helpers ---------------- */
  const fp = (k, sn) => ({
    k,
    err: shown(k, sn),
    onTouch: () => setTouched((x) => (x[k] ? x : { ...x, [k]: true })),
    optText: T("AST_F_OPTIONAL", "Optional"),
  });
  const inText = (k, s, label, req, o = {}) => (
    <Fld {...fp(k, s)} label={label} req={req} help={o.help} hint={o.hint} full={o.full} ro={o.ro}>
      <TextInput
        t={t}
        type={o.type || "text"}
        name={k}
        value={o.value !== undefined ? o.value : f[k]}
        onChange={(e) => (o.onChange ? o.onChange(e.target.value) : set(k, e.target.value))}
        disable={!!o.ro}
        readOnly={!!o.ro}
        max={o.max}
        min={o.min}
        placeholder={o.ph}
        maxlength={o.maxlength}
        step={o.step}
      />
    </Fld>
  );
  const inArea = (k, s, label, req, o = {}) => (
    <Fld {...fp(k, s)} label={label} req={req} help={o.help} hint={o.hint} full>
      <textarea name={k} value={o.value !== undefined ? o.value : f[k]} onChange={(e) => (o.onChange ? o.onChange(e.target.value) : set(k, e.target.value))} maxLength={o.maxlength || 500} />
    </Fld>
  );
  const inDate = (k, s, label, req, o = {}) => inText(k, s, label, req, { ...o, type: "date", max: o.max === undefined ? todayStr() : o.max });
  const inMoney = (k, s, label, req, o = {}) => {
    const val = o.value !== undefined ? o.value : f[k];
    return (
      <Fld {...fp(k, s)} label={label} req={req} help={o.help} hint={o.hint || (val !== "" && val != null && !isNaN(Number(val)) ? inr(val) : "")} ro={o.ro}>
        <div className="ast2-money">
          <span>₹</span>
          <TextInput t={t} type="text" name={k} value={val} onChange={(e) => (o.onChange ? o.onChange(cleanMoney(e.target.value)) : set(k, cleanMoney(e.target.value)))} disable={!!o.ro} readOnly={!!o.ro} placeholder={o.ph || "0.00"} />
        </div>
      </Fld>
    );
  };
  const inSelect = (k, s, label, req, options, selected, onPick, o = {}) => (
    <Fld {...fp(k, s)} label={label} req={req} help={o.help} hint={o.hint} full={o.full}>
      <Dropdown t={t} selected={selected || undefined} select={onPick} option={options} optionKey="i18nKey" placeholder={T("AST_F_SELECT", "Select")} disable={!!o.disable} />
    </Fld>
  );
  // MDMS-driven field (category specific)
  const dynField = (row, s) => {
    const k = "ad_" + row.name;
    const label = t(row.code);
    const nice = (n) => ({ isitFenced: "Is the land fenced?" }[n]) || String(n).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
    const lab = label === row.code || label === row.name ? nice(row.name) : label;
    const hlp = t(row.code + "_INFO");
    const help = hlp && hlp !== row.code + "_INFO" ? hlp : undefined;
    const req = !!row.isMandatory;
    const v = f.ad[row.name];
    if (row.type === "dropdown") return <React.Fragment key={k}>{inSelect(k, s, lab, req, row.options || [], v, (x) => setAd(row.name, x), { help })}</React.Fragment>;
    if (row.type === "date") return <React.Fragment key={k}>{inDate(k, s, lab, req, { value: v || "", onChange: (x) => setAd(row.name, x), help, max: row.name === "leaseEndDate" ? undefined : todayStr() })}</React.Fragment>;
    if (row.type === "textArea") return <React.Fragment key={k}>{inArea(k, s, lab, req, { value: v || "", onChange: (x) => setAd(row.name, x), help, maxlength: 200 })}</React.Fragment>;
    if (row.type === "num") return <React.Fragment key={k}>{inText(k, s, lab, req, { value: v ?? "", onChange: (x) => setAd(row.name, x.replace(/[^0-9.]/g, "")), help })}</React.Fragment>;
    return <React.Fragment key={k}>{inText(k, s, lab, req, { value: v || "", onChange: (x) => setAd(row.name, x), help, maxlength: 200 })}</React.Fragment>;
  };

  /* ---------------- sections ---------------- */
  const S1 = (
    <div className="ast2-grid">
      {inText("name", 0, T("AST_F_NAME", "Asset Name"), true, { full: true, maxlength: 100, hint: T("AST_F_NAME_HINT", "A short name people will recognise, for example “Road Roller 8 Tonne” or “Zonal Office Building”.") })}
      {inSelect("parent", 0, T("AST_F_CATEGORY", "Asset Category"), true, parentOpts, f.parent, onParent, { hint: T("AST_F_CATEGORY_HINT", "The main type of the asset.") })}
      {inSelect("sub", 0, T("AST_F_SUBCATEGORY", "Asset Subcategory"), true, subOpts, f.sub, (x) => setF((s) => ({ ...s, sub: x, ad: {} })), { disable: !f.parent, hint: f.parent ? "" : T("AST_F_SUB_FIRST", "Choose the Asset Category first.") })}
      {inSelect("dept", 0, T("AST_F_DEPT", "Department"), true, deptOpts, f.dept, (x) => set("dept", x), { hint: T("AST_F_DEPT_HINT", "The department that owns or uses this asset.") })}
      {inSelect("fy", 0, T("AST_F_FY", "Financial Year"), true, yearOpts, f.fy, (x) => set("fy", x), { hint: T("AST_F_FY_HINT", "Filled in with the current financial year. Change it only if the asset belongs to another year.") })}
      <Fld {...fp("assetId", 0)} label={T("AST_F_ASSETID", "Asset ID")} req ro hint={T("AST_F_ASSETID_HINT", "Generated automatically by the system. It cannot be changed.")}>
        <TextInput t={t} type="text" name="assetId" value={assetIdShown} disable readOnly placeholder={T("AST_F_ID_PENDING", "Generating…")} onChange={() => {}} />
      </Fld>
      {inArea("desc", 0, T("AST_F_DESC", "Asset Description"), false, { hint: T("AST_F_DESC_HINT", "Anything that helps to identify the asset (make, size, colour, purpose).") })}
    </div>
  );

  const wardOpts = tree;
  const locOpts = f.ward ? (tree.find((w) => w.code === f.ward.code)?.localities || []) : [];
  const S2 = (
    <div className="ast2-grid">
      <Fld {...fp("city", 1)} label={T("AST_F_CITY", "City / Municipal Corporation")} req ro hint={T("AST_F_CITY_HINT", "Your login city. It cannot be changed.")}>
        <TextInput t={t} type="text" name="city" value={city?.name || city?.code || ""} disable readOnly onChange={() => {}} />
      </Fld>
      {inSelect("ward", 1, T("AST_F_WARD", "Ward"), true, wardOpts, f.ward, (x) => setF((s) => ({ ...s, ward: x, locality: null })), {})}
      {inSelect("locality", 1, T("AST_F_LOCALITY", "Locality / Area"), true, locOpts, f.locality, (x) => setF((s) => ({ ...s, locality: x, pincode: s.pincode || (x.pincode ? String(x.pincode) : "") })), { disable: !f.ward, hint: f.ward ? "" : T("AST_F_LOC_FIRST", "Choose the Ward first.") })}
      {inText("pincode", 1, T("AST_F_PIN", "Pincode"), true, { onChange: (x) => set("pincode", x.replace(/\D/g, "").slice(0, 6)), ph: "401201" })}
      {inText("line1", 1, T("AST_F_ADDR1", "Address Line 1"), true, { maxlength: 200, hint: T("AST_F_ADDR1_HINT", "Building, road or landmark.") })}
      {inText("line2", 1, T("AST_F_ADDR2", "Address Line 2"), false, { maxlength: 200 })}
      {inText("plot", 1, T("AST_F_PLOT", "Plot / Door Number"), false, { maxlength: 50 })}
      <div className="ast2-full" style={{ fontSize: 14, color: "#505a5f" }}>
        {T("AST_F_GPS_NOTE", "Latitude and longitude are not required. Fill both if you know them (for example from a mobile map) or use the location button.")}
      </div>
      {inText("lat", 1, T("AST_F_LAT", "Latitude"), false, { ph: "19.3919", onChange: (x) => set("lat", x.replace(/[^0-9.\-]/g, "").slice(0, 12)) })}
      {inText("lng", 1, T("AST_F_LNG", "Longitude"), false, { ph: "72.8397", onChange: (x) => set("lng", x.replace(/[^0-9.\-]/g, "").slice(0, 12)) })}
      <div className="ast2-full" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button
          type="button"
          className="ast2-btn sec sm"
          onClick={() => {
            if (!("geolocation" in navigator)) return setToast({ error: true, label: T("AST_F_GEO_NA", "Location is not available in this browser.") });
            navigator.geolocation.getCurrentPosition(
              (p) => setF((s) => ({ ...s, lat: String(Number(p.coords.latitude.toFixed(6))), lng: String(Number(p.coords.longitude.toFixed(6))) })),
              () => setToast({ error: true, label: T("AST_F_GEO_FAIL", "Could not read your location. Please allow location access or type the values.") })
            );
          }}
        >
          <LocationIcon styles={{ width: "14px", border: "none", verticalAlign: "middle" }} className="fill-path-primary-main" /> {T("AST_F_USE_LOC", "Use my current location")}
        </button>
        {f.lat !== "" && f.lng !== "" && !errMap.lat && !errMap.lng ? (
          <button type="button" className="ast2-btn sec sm" onClick={() => setShowMap(true)}>
            {f.geometry ? T("AST_F_MAP_EDIT", "Edit marked area on map") : T("AST_F_MAP_MARK", "Mark area on map")} ({T("AST_F_OPTIONAL", "Optional")})
          </button>
        ) : null}
      </div>
    </div>
  );

  const S3 = (
    <div className="ast2-grid">
      {inSelect("mode", 2, T("AST_F_MODE", "Mode of Acquisition"), true, modeOpts, f.mode, (x) => setF((s) => ({ ...s, mode: x, cost: NO_COST_MODES.includes(x.code) ? "" : s.cost })), { hint: T("AST_F_MODE_HINT", "How did the municipality get this asset?") })}
      {inDate("acqDate", 2, T("AST_F_ACQ_DATE", "Date of Acquisition"), true, { hint: T("AST_F_ACQ_DATE_HINT", "The date the asset was bought, completed, received or taken over.") })}
      {costApplicable
        ? inMoney("cost", 2, T("AST_F_ACQ_COST", "Acquisition Cost"), true, { hint: undefined, help: T("AST_F_ACQ_COST_HELP", "Total amount spent to get the asset ready for use, including transport and installation. This is entered once and used in the Financial Details too.") })
        : (
          <Fld {...fp("cost", 2)} label={T("AST_F_ACQ_COST", "Acquisition Cost")} req={false} ro hint={T("AST_F_NOCOST", "No cost applies when an asset is donated or gifted. It is recorded as ₹ 0.")}>
            <TextInput t={t} type="text" name="cost" value="₹ 0" disable readOnly onChange={() => {}} />
          </Fld>
        )}
      {inSelect("source", 2, T("AST_F_SOURCE", "Source of Finance"), true, financeOpts, f.source, (x) => set("source", x), { hint: T("AST_F_SOURCE_HINT", "Where did the money come from? Choose “Not Applicable” if no money was spent.") })}
      {showOrder ? inText("poNo", 2, T("AST_F_PO", "Purchase / Work Order Number"), false, { maxlength: 50 }) : null}
      {showOrder ? inText("vendor", 2, T("AST_F_VENDOR", "Vendor / Contractor Name"), false, { maxlength: 100 }) : null}
      {showInvoice ? inText("invNo", 2, T("AST_F_INV", "Invoice Number"), false, { maxlength: 50 }) : null}
      {showInvoice ? inDate("invDate", 2, T("AST_F_INV_DATE", "Invoice Date"), false, {}) : null}
      {isLandBldg ? acqExtra.filter(isVisible).map((row) => dynField(row, 2)) : null}
    </div>
  );

  const S4 = (
    <div className="ast2-grid">
      <Fld {...fp("costRO", 3)} label={T("AST_F_ORIG_COST", "Original / Acquisition Cost")} req={costApplicable} ro hint={T("AST_F_ORIG_HINT", "Filled in from the Acquisition Details. Change it in step 3.")}>
        <div className="ast2-money">
          <span>₹</span>
          <TextInput t={t} type="text" name="costRO" value={costApplicable ? (f.cost !== "" ? inr(f.cost).replace("₹", "").trim() : "") : "0"} disable readOnly onChange={() => {}} />
        </div>
      </Fld>
      {inMoney("bookValue", 3, T("AST_F_BOOK", "Current Book Value"), false, { help: T("AST_F_BOOK_HELP", "The value in your accounts today. If you leave it empty, it starts equal to the acquisition cost."), ph: costApplicable && f.cost ? String(f.cost) : "0.00" })}
      {inMoney("marketValue", 3, T("AST_F_MARKET", "Market Value"), false, { help: T("AST_F_MARKET_HELP", "What the asset would sell for today, if known.") })}
      {isLandBldg ? inMoney("circleRate", 3, T("AST_F_CIRCLE", "Circle Rate (Government Rate)"), false, { help: T("AST_F_CIRCLE_HELP", "The government-notified rate for the land or building, if known.") }) : null}
      <Fld {...fp("depRate", 3)} label={T("AST_F_DEPRATE", "Depreciation Rate (%)")} req={false} ro hint={T("AST_F_DEPRATE_HINT", "Set automatically from the asset category. It is a fixed rule and cannot be edited here.")}>
        <TextInput t={t} type="text" name="depRate" value={f.depRate} disable readOnly onChange={() => {}} />
      </Fld>
      {inSelect("depMethod", 3, T("AST_F_DEPMETHOD", "Depreciation Method"), false, methodOpts, f.depMethod, (x) => set("depMethod", x), { hint: T("AST_F_DEPMETHOD_HINT", "How the value is reduced each year. Filled in from the category; change only if instructed.") })}
      {inText("life", 3, T("AST_F_LIFE", "Useful Life (years)"), false, { onChange: (x) => set("life", x.replace(/\D/g, "").slice(0, 3)), hint: T("AST_F_LIFE_HINT", "How many years the asset is expected to last.") })}
    </div>
  );

  const S5 = !f.parent ? (
    <div className="ast2-help">{T("AST_F_PHYS_FIRST", "Choose the Asset Category in step 1 to see the details that apply.")}</div>
  ) : physFields.filter(isVisible).length === 0 ? (
    <div className="ast2-help">{T("AST_F_PHYS_NONE", "No extra physical details are needed for this type of asset. You can continue.")}</div>
  ) : (
    <div className="ast2-grid">{physFields.filter(isVisible).map((row) => dynField(row, 4))}</div>
  );

  const S6 = (
    <div className="ast2-grid">
      {inSelect("cond", 5, T("AST_F_COND", "Current Asset Condition"), true, condOpts, f.cond, (x) => set("cond", x), { hint: T("AST_F_COND_HINT", "What state is the asset in right now?") })}
      {inSelect("freq", 5, T("AST_F_FREQ", "Maintenance Frequency"), false, cycleOpts, f.freq, (x) => set("freq", x), { hint: T("AST_F_FREQ_HINT", "How often it should be serviced or inspected.") })}
      {inDate("lastM", 5, T("AST_F_LASTM", "Last Maintenance Date"), false, {})}
      {inDate("nextM", 5, T("AST_F_NEXTM", "Next Maintenance Date"), false, { max: undefined, min: f.lastM || undefined })}
      {inArea("remarks", 5, T("AST_F_REMARKS", "Maintenance Remarks"), false, {})}
    </div>
  );

  const S7 = (
    <div>
      {docSlots.map((d) => {
        const files = f.docs.filter((x) => x.documentType === d.code);
        const label = T(d.code.replaceAll(".", "_"), d.code);
        const err = shown("doc_" + d.code, 6);
        return (
          <div className={`ast2-doc ast2-fld${err ? " bad" : ""}`} key={d.code} data-k={"doc_" + d.code}>
            <Lbl text={label} req={d.required} optText={T("AST_F_OPTIONAL", "Optional")} />
            {d.hint ? <div className="ast2-help" style={{ marginBottom: 8 }}>{d.hint}</div> : null}
            {files.map((x, i) => (
              <div className="ast2-file" key={x.fileStoreId + i}>
                <span>📎 {x.name || T("AST_F_FILE", "Uploaded file")}{x.latitude && x.longitude ? ` · 📍 ${Number(x.latitude).toFixed(4)}, ${Number(x.longitude).toFixed(4)}` : ""}</span>
                <button type="button" onClick={() => setF((p) => ({ ...p, docs: p.docs.filter((y) => y !== x) }))}>{T("AST_F_REMOVE", "Remove")}</button>
              </div>
            ))}
            <div style={{ marginTop: 8 }}>
              <label className="ast2-btn sec sm" style={{ display: "inline-flex", alignItems: "center", cursor: "pointer" }}>
                {uploading[d.code] ? T("AST_F_UPLOADING", "Uploading…") : files.length ? T("AST_F_ADD_MORE", "Add another file") : T("AST_F_CHOOSE", "Choose file(s)")}
                <input type="file" multiple accept=".pdf,.jpeg,.jpg,.png" style={{ display: "none" }} onChange={(e) => { uploadFiles(d.code, e.target.files); e.target.value = ""; }} />
              </label>
              {!files.length && !uploading[d.code] ? <span className="ast2-help" style={{ marginLeft: 10 }}>{T("AST_F_NOFILE", "No file uploaded")}</span> : null}
            </div>
            {err ? <div className="ast2-err">{err}</div> : null}
          </div>
        );
      })}
    </div>
  );

  // review
  const dd = (v) => (v === "" || v == null ? "—" : v);
  const opt = (o) => (o ? t(o.i18nKey) !== o.i18nKey ? t(o.i18nKey) : o.value || o.code : "—");
  const physRows = physFields.filter(isVisible).map((row) => {
    const v = f.ad[row.name];
    const lab = t(row.code) === row.code ? row.name : t(row.code);
    return [lab, row.type === "dropdown" ? opt(v) : row.type === "date" ? fmtDate(v) : dd(v)];
  });
  const REVIEW = [
    [0, [
      [T("AST_F_NAME", "Asset Name"), dd(f.name)], [T("AST_F_CATEGORY", "Asset Category"), opt(f.parent)], [T("AST_F_SUBCATEGORY", "Asset Subcategory"), opt(f.sub)],
      [T("AST_F_DEPT", "Department"), opt(f.dept)], [T("AST_F_ASSETID", "Asset ID"), dd(assetIdShown)], [T("AST_F_FY", "Financial Year"), opt(f.fy)], [T("AST_F_DESC", "Asset Description"), dd(f.desc)],
    ]],
    [1, [
      [T("AST_F_CITY", "City / Municipal Corporation"), city?.name || city?.code], [T("AST_F_WARD", "Ward"), opt(f.ward)], [T("AST_F_LOCALITY", "Locality / Area"), opt(f.locality)],
      [T("AST_F_ADDR1", "Address Line 1"), dd(f.line1)], [T("AST_F_ADDR2", "Address Line 2"), dd(f.line2)], [T("AST_F_PLOT", "Plot / Door Number"), dd(f.plot)], [T("AST_F_PIN", "Pincode"), dd(f.pincode)],
      [T("AST_F_LAT", "Latitude"), dd(f.lat)], [T("AST_F_LNG", "Longitude"), dd(f.lng)],
    ]],
    [2, [
      [T("AST_F_MODE", "Mode of Acquisition"), opt(f.mode)], [T("AST_F_ACQ_DATE", "Date of Acquisition"), fmtDate(f.acqDate) || "—"], [T("AST_F_ACQ_COST", "Acquisition Cost"), costApplicable ? dd(inr(f.cost)) : "₹ 0"],
      [T("AST_F_SOURCE", "Source of Finance"), opt(f.source)],
      ...(showOrder ? [[T("AST_F_PO", "Purchase / Work Order Number"), dd(f.poNo)], [T("AST_F_VENDOR", "Vendor / Contractor Name"), dd(f.vendor)]] : []),
      ...(showInvoice ? [[T("AST_F_INV", "Invoice Number"), dd(f.invNo)], [T("AST_F_INV_DATE", "Invoice Date"), fmtDate(f.invDate) || "—"]] : []),
      ...(isLandBldg ? acqExtra.filter(isVisible).map((row) => [t(row.code) === row.code ? row.name : t(row.code), row.type === "date" ? fmtDate(f.ad[row.name]) || "—" : dd(f.ad[row.name])]) : []),
    ]],
    [3, [
      [T("AST_F_ORIG_COST", "Original / Acquisition Cost"), costApplicable ? dd(inr(f.cost)) : "₹ 0"], [T("AST_F_BOOK", "Current Book Value"), f.bookValue !== "" ? inr(f.bookValue) : T("AST_F_SAME_AS_COST", "Same as acquisition cost")],
      [T("AST_F_MARKET", "Market Value"), dd(inr(f.marketValue))],
      ...(isLandBldg ? [[T("AST_F_CIRCLE", "Circle Rate (Government Rate)"), dd(inr(f.circleRate))]] : []),
      [T("AST_F_DEPRATE", "Depreciation Rate (%)"), dd(f.depRate)], [T("AST_F_DEPMETHOD", "Depreciation Method"), opt(f.depMethod)], [T("AST_F_LIFE", "Useful Life (years)"), f.life ? f.life + " " + T("AST_F_YEARS", "years") : "—"],
    ]],
    [4, physRows.length ? physRows : [[T("AST_F_PHYS_NONE_SHORT", "No extra physical details for this asset type"), ""]]],
    [5, [
      [T("AST_F_COND", "Current Asset Condition"), opt(f.cond)], [T("AST_F_LASTM", "Last Maintenance Date"), fmtDate(f.lastM) || "—"], [T("AST_F_NEXTM", "Next Maintenance Date"), fmtDate(f.nextM) || "—"],
      [T("AST_F_FREQ", "Maintenance Frequency"), opt(f.freq)], [T("AST_F_REMARKS", "Maintenance Remarks"), dd(f.remarks)],
    ]],
    [6, docSlots.map((d) => [T(d.code.replaceAll(".", "_"), d.code), f.docs.filter((x) => x.documentType === d.code).map((x) => x.name || "file").join(", ") || "—"])],
  ];
  const S8 = (
    <div>
      {errors.length ? (
        <div className="ast2-bad">
          <b>{T("AST_F_ISSUES", "Please fix these before submitting:")}</b>
          {errors.slice(0, 12).map((e, i) => (
            <a key={i} onClick={() => { setShowStep((s) => ({ ...s, [e.step]: true })); goto(e.step); }}>
              {STEPS[e.step][1] ? T(STEPS[e.step][0], STEPS[e.step][1]) : ""}: {e.msg}
            </a>
          ))}
        </div>
      ) : (
        <div className="ast2-banner">✔ {T("AST_F_ALLGOOD", "Everything required is filled in. Check the summary and submit.")}</div>
      )}
      {REVIEW.map(([s, rows]) => (
        <div className="ast2-sec" key={s}>
          <div className="hd">
            <span>{s + 1}. {T(STEPS[s][0], STEPS[s][1])}</span>
            <button type="button" className="ast2-btn sec sm" onClick={() => goto(s)}>{T("AST_F_EDIT", "Edit")}</button>
          </div>
          <dl>
            {rows.map(([a, b], i) => (
              <React.Fragment key={i}>
                <dt>{a}</dt>
                <dd>{b}</dd>
              </React.Fragment>
            ))}
          </dl>
        </div>
      ))}
      <div className="ast2-help" style={{ marginBottom: 10 }}>{T("AST_F_SUBMIT_NOTE", "Submitting sends the asset to the verifier and then the approver. You cannot change it while it is waiting for them.")}</div>
    </div>
  );
  const BODY = [S1, S2, S3, S4, S5, S6, S7, S8];

  return (
    <div className="ast2" ref={rootRef}>
      <style>{CSS}</style>
      <div className="ast2-note">{T("AST_F_MANDATORY_NOTE_PRE", "Fields marked with")} <b>*</b> {T("AST_F_MANDATORY_NOTE_POST", "are mandatory.")}</div>
      {draftInfo && !draftInfo.justSaved ? (
        <div className="ast2-banner">
          <span>{T("AST_F_DRAFT_FOUND", "A draft saved on this computer was found")} ({new Date(draftInfo.savedAt).toLocaleString()}).</span>
          <button type="button" className="ast2-btn sm" onClick={restoreDraft}>{T("AST_F_RESTORE", "Restore draft")}</button>
          <button type="button" className="ast2-btn sec sm" onClick={discardDraft}>{T("AST_F_DISCARD", "Discard")}</button>
        </div>
      ) : null}
      <ol className="ast2-steps">
        {STEPS.map(([k, en], i) => {
          const done = i <= maxStep && i !== step && stepErrCount(i) === 0;
          return (
            <li key={k} className={step === i ? "cur" : ""} style={{ flex: "1 1 0" }}>
              <button type="button" className={`ast2-step${step === i ? " cur" : ""}${done ? " done" : ""}${i > maxStep ? " dis" : ""}`} style={{ width: "100%" }} onClick={() => i <= maxStep && goto(i)} title={T(k, en)}>
                <span className="n">{done ? "✓" : i + 1}</span>
                <br />
                {T(k, en)}
              </button>
            </li>
          );
        })}
      </ol>
      <div className="ast2-card">
        <h2 className="ast2-h">{step + 1}. {T(STEPS[step][0], STEPS[step][1])}</h2>
        <p className="ast2-sub">{T("AST_F_SUB" + (step + 1), SUBS[step])}</p>
        {BODY[step]}
      </div>
      <div className="ast2-nav">
        <div className="grp">
          <button type="button" className="ast2-btn sec" disabled={step === 0 || submitting} onClick={() => goto(step - 1)}>{T("AST_F_BACK", "Back")}</button>
          <button type="button" className="ast2-btn sec" disabled={submitting} onClick={saveDraft} title={T("AST_F_DRAFT_TIP", "Saved only in this browser on this computer; it is not sent to the server.")}>{T("AST_F_SAVE_DRAFT", "Save Draft")}</button>
        </div>
        <div className="grp">
          {step < 7 ? (
            <button type="button" className="ast2-btn" onClick={next}>{step === 6 ? T("AST_F_REVIEW", "Review") : T("AST_F_NEXT", "Next")}</button>
          ) : (
            <button type="button" className="ast2-btn" disabled={submitting || errors.length > 0 || anyUploading} onClick={submit}>
              {submitting ? T("AST_F_SUBMITTING", "Submitting…") : T("AST_F_SUBMIT", "Submit for Approval")}
            </button>
          )}
        </div>
      </div>
      {showMap && (
        <MarkOnMap
          key="astv2-map"
          onGeometrySave={(g) => set("geometry", g)}
          onAreaSave={(a) => setF((p) => (p.parent?.code === "LAND" && p.ad.area ? p : { ...p, ad: { ...p.ad, area: a } }))}
          savedGeometry={f.geometry}
          savedArea={f.ad.area || null}
          closeModal={() => setShowMap(false)}
          location={{ lat: Number(f.lat), lng: Number(f.lng) }}
        />
      )}
      {toast && <Toast error={toast.error} warning={toast.warning} label={toast.label} onClose={() => setToast(null)} />}
    </div>
  );
};

export default LocalAddAssetForm;
