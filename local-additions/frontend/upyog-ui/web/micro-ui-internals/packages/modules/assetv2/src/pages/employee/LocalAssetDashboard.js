// LOCAL ADDITION (not part of upstream UPYOG). Asset Dashboard: headline numbers and simple charts built from the
// asset report service (rainmaker-asset reports). No extra backend. Route is injected by the local Vite wrapper
// (vite.config.local.mjs, plugin "local-asset-dashboard-route"). Access: same roles as the reports (ASSET_APPROVER).
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

const inr = (n) => "₹ " + new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0));
const num = (n) => new Intl.NumberFormat("en-IN").format(Number(n) || 0);

const fetchReport = async (name, tenantId, token) => {
  const res = await fetch(`/report/rainmaker-asset/${name}/_get?tenantId=${tenantId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "auth-token": token },
    body: JSON.stringify({
      RequestInfo: { apiId: "Rainmaker", ver: "1.0", ts: Date.now(), authToken: token, msgId: "dashboard|en_IN" },
      tenantId,
      reportName: name,
      searchParams: [],
    }),
  });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const json = await res.json();
  const cols = (json.reportHeader || []).map((h) => h.name);
  return (json.reportData || [])
    .filter((r) => Array.isArray(r))
    .map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
};

const sum = (rows, k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
const groupSum = (rows, key, val) => {
  const m = {};
  rows.forEach((r) => {
    const k = r[key] ?? "-";
    m[k] = (m[k] || 0) + (val ? Number(r[val]) || 0 : 1);
  });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
};

const Kpi = ({ label, value, sub, color }) => (
  <div style={{ flex: "1 1 190px", background: "#fff", borderRadius: 8, padding: "16px 18px", borderLeft: `5px solid ${color}`, boxShadow: "0 1px 4px rgba(0,0,0,.12)" }}>
    <div style={{ fontSize: 13, color: "#505a5f" }}>{label}</div>
    <div style={{ fontSize: 26, fontWeight: 700, color: "#0b0c0c", marginTop: 4 }}>{value}</div>
    {sub ? <div style={{ fontSize: 12, color: "#505a5f", marginTop: 2 }}>{sub}</div> : null}
  </div>
);

const Bars = ({ title, rows, fmt, color, t }) => {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <div style={{ flex: "1 1 420px", background: "#fff", borderRadius: 8, padding: 18, boxShadow: "0 1px 4px rgba(0,0,0,.12)" }}>
      <div style={{ fontWeight: 700, marginBottom: 12 }}>{title}</div>
      {rows.length === 0 ? <div style={{ color: "#505a5f" }}>{t("AST_DASH_NO_DATA")}</div> : null}
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: "flex", alignItems: "center", margin: "7px 0", fontSize: 13 }}>
          <div style={{ width: 170, paddingRight: 8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={t(k)}>{t(k)}</div>
          <div style={{ flex: 1, background: "#eef0f3", borderRadius: 4, height: 18 }}>
            <div style={{ width: `${(v / max) * 100}%`, background: color, height: 18, borderRadius: 4, minWidth: v > 0 ? 3 : 0 }} />
          </div>
          <div style={{ width: 105, textAlign: "right", paddingLeft: 8, fontWeight: 600 }}>{fmt(v)}</div>
        </div>
      ))}
    </div>
  );
};

const LocalAssetDashboard = () => {
  const { t } = useTranslation();
  const tenantId = Digit.ULBService.getCurrentTenantId();
  const [state, setState] = useState({ loading: true, error: null, d: null });

  useEffect(() => {
    const token = Digit.UserService.getUser()?.access_token;
    const names = ["AssetapplicationReport", "AssetValuationReport", "AssetCountReport", "AssetDepreciationReport", "AssetMaintenanceReport", "AssetDisposalReport", "AssetAssignmentReport"];
    Promise.all(names.map((n) => fetchReport(n, tenantId, token)))
      .then(([apps, valuation, count, depr, maint, disposal, assign]) => setState({ loading: false, error: null, d: { apps, valuation, count, depr, maint, disposal, assign } }))
      .catch((e) => setState({ loading: false, error: e.message, d: null }));
  }, [tenantId]);

  const wrap = { padding: "8px 16px 40px" };
  if (state.loading) return <div style={wrap}>{t("AST_DASH_LOADING")}</div>;
  if (state.error) return <div style={wrap}><h2>{t("AST_DASHBOARD")}</h2><div style={{ color: "#d4351c" }}>{t("AST_DASH_ERROR")}: {state.error}</div></div>;

  const { apps, valuation, count, depr, maint, disposal, assign } = state.d;
  const original = sum(valuation, "originalcost");
  const book = sum(valuation, "bookvalue");
  const written = sum(valuation, "accumulated");
  const maintCost = sum(maint, "cost_of_maintenance");
  const recent = [...maint].sort((a, b) => Number(b.created_time) - Number(a.created_time)).slice(0, 5);

  return (
    <div style={wrap}>
      <h2 style={{ margin: "8px 0 4px" }}>{t("AST_DASHBOARD")}</h2>
      <div style={{ color: "#505a5f", fontSize: 12, marginBottom: 14 }}>{t("AST_DASH_NOTE")}</div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginBottom: 14 }}>
        <Kpi label={t("AST_DASH_TOTAL_ASSETS")} value={num(apps.length)} sub={t("AST_DASH_APPROVED_ONLY") + ": " + num(valuation.reduce((s, r) => s + (Number(r.assetcount) || 0), 0))} color="#a82227" />
        <Kpi label={t("AST_DASH_ORIGINAL_COST")} value={inr(original)} color="#0f5f8a" />
        <Kpi label={t("AST_DASH_BOOK_VALUE")} value={inr(book)} color="#00703c" />
        <Kpi label={t("AST_DASH_WRITTEN_DOWN")} value={inr(written)} sub={original ? ((written / original) * 100).toFixed(1) + "% " + t("AST_DASH_OF_COST") : ""} color="#f47738" />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginBottom: 14 }}>
        <Kpi label={t("AST_DASH_MAINT_RECORDS")} value={num(maint.length)} sub={t("AST_DASH_MAINT_COST") + ": " + inr(maintCost)} color="#6f72b8" />
        <Kpi label={t("AST_DASH_DISPOSALS")} value={num(disposal.length)} sub={t("AST_DASH_RECEIVED") + ": " + inr(sum(disposal, "amountreceived"))} color="#505a5f" />
        <Kpi label={t("AST_DASH_DEPR_ROWS")} value={num(depr.length)} sub={t("AST_DASH_DEPR_TOTAL") + ": " + inr(sum(depr, "depreciationvalue"))} color="#b58840" />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginBottom: 14 }}>
        <Bars t={t} title={t("AST_DASH_BY_CATEGORY_COUNT")} rows={groupSum(count, "parentcategory", "total_applications")} fmt={num} color="#a82227" />
        <Bars t={t} title={t("AST_DASH_BY_CATEGORY_VALUE")} rows={groupSum(count, "parentcategory", "total_originalbookvalue")} fmt={inr} color="#0f5f8a" />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginBottom: 14 }}>
        <Bars t={t} title={t("AST_DASH_BY_DEPT_COST")} rows={groupSum(valuation, "department", "originalcost")} fmt={inr} color="#00703c" />
        <Bars t={t} title={t("AST_DASH_DEPR_BY_CATEGORY")} rows={groupSum(depr, "parentcategory", "depreciationvalue")} fmt={inr} color="#f47738" />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginBottom: 14 }}>
        <Bars t={t} title={t("AST_DASH_APPS_BY_STATUS")} rows={groupSum(apps, "AssetStatus")} fmt={num} color="#6f72b8" />
        <Bars t={t} title={t("AST_DASH_MAINT_BY_TYPE")} rows={groupSum(maint, "maintenance_type", "cost_of_maintenance")} fmt={inr} color="#1d70b8" />
      </div>

      <div style={{ background: "#fff", borderRadius: 8, padding: 18, boxShadow: "0 1px 4px rgba(0,0,0,.12)" }}>
        <div style={{ fontWeight: 700, marginBottom: 10 }}>{t("AST_DASH_RECENT_MAINT")}</div>
        <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left", borderBottom: "2px solid #d6d7d9" }}>
              <th style={{ padding: 6 }}>{t("AST_DASH_ASSET")}</th><th>{t("AST_DASH_TYPE")}</th><th>{t("AST_DASH_VENDOR")}</th><th style={{ textAlign: "right" }}>{t("AST_DASH_COST")}</th>
            </tr>
          </thead>
          <tbody>
            {recent.map((r, i) => (
              <tr key={i} style={{ borderBottom: "1px solid #eef0f3" }}>
                <td style={{ padding: 6 }}>{r.applicationno}</td><td>{r.maintenance_type}</td><td>{r.vendor}</td><td style={{ textAlign: "right" }}>{r.cost_of_maintenance ? inr(r.cost_of_maintenance) : "-"}</td>
              </tr>
            ))}
            {recent.length === 0 ? <tr><td colSpan={4} style={{ padding: 6 }}>{t("AST_DASH_NO_DATA")}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default LocalAssetDashboard;
