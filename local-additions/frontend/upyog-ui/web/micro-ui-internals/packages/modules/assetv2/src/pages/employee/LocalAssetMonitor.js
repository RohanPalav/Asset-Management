// LOCAL ADDITION (not part of upstream UPYOG). Asset Monitor: a live board of every approved asset - usage status,
// who holds it, and maintenance state - refreshed by polling the asset report service every few seconds, with a
// feed of changes seen since the page was opened. "Real time" here means polling (no IoT / push). Route injected by
// the local Vite wrapper (plugin "local-asset-dashboard-route"). Access: same roles as the reports (ASSET_APPROVER).
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

const REFRESH_MS = 10000;
const MAINT_COLORS = { OVERDUE: "#d4351c", DUE_SOON: "#f47738", SCHEDULED: "#00703c", NO_SCHEDULE: "#505a5f", DISPOSED: "#505a5f" };
const USAGE_COLORS = { IN_USE: "#00703c", REPAIRED: "#1d70b8", DISPOSED: "#505a5f", DISPOSED_AND_SOLD: "#505a5f" };

const fmtDate = (sec) => (sec ? new Date(Number(sec) * 1000).toISOString().slice(0, 10) : "-");
const inr = (n) => "₹ " + new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0));

const fetchMonitor = async (tenantId, token) => {
  const res = await fetch(`/report/rainmaker-asset/AssetMonitorReport/_get?tenantId=${tenantId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "auth-token": token },
    body: JSON.stringify({
      RequestInfo: { apiId: "Rainmaker", ver: "1.0", ts: Date.now(), authToken: token, msgId: "monitor|en_IN" },
      tenantId,
      reportName: "AssetMonitorReport",
      searchParams: [],
    }),
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const json = await res.json();
  const cols = (json.reportHeader || []).map((h) => h.name);
  return (json.reportData || []).filter((r) => Array.isArray(r)).map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
};

const Badge = ({ text, color }) => (
  <span style={{ background: color, color: "#fff", borderRadius: 10, padding: "2px 9px", fontSize: 12, whiteSpace: "nowrap" }}>{text}</span>
);

const Chip = ({ label, count, active, onClick, color }) => (
  <button
    type="button"
    onClick={onClick}
    style={{ border: `2px solid ${color}`, background: active ? color : "#fff", color: active ? "#fff" : color, borderRadius: 18, padding: "5px 14px", margin: "0 8px 8px 0", cursor: "pointer", fontWeight: 600 }}
  >
    {label} · {count}
  </button>
);

const LocalAssetMonitor = () => {
  const { t } = useTranslation();
  const tenantId = Digit.ULBService.getCurrentTenantId();
  const tv = (prefix, v) => { const k = prefix + v; const r = t(k); return !r || r === k ? v : r; };
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const live = true;
  const [updated, setUpdated] = useState(null);
  const [filter, setFilter] = useState("ALL");
  const [changes, setChanges] = useState([]);
  const [flash, setFlash] = useState({});
  const prev = useRef(null);

  const load = () => {
    const token = Digit.UserService.getUser()?.access_token;
    fetchMonitor(tenantId, token)
      .then((data) => {
        const now = new Date();
        if (prev.current) {
          const found = [];
          const marks = {};
          data.forEach((r) => {
            const o = prev.current[r.applicationno];
            if (!o) {
              found.push(`${r.applicationno}: ${t("AST_MON_NEW_ASSET")}`);
              marks[r.applicationno] = 1;
              return;
            }
            if (o.usage !== r.usage) found.push(`${r.applicationno}: ${t("AST_MON_USAGE")} ${o.usage} → ${r.usage}`);
            if (o.maintstate !== r.maintstate) found.push(`${r.applicationno}: ${t("AST_MON_MAINT")} ${o.maintstate} → ${r.maintstate}`);
            if (o.nextmaintenance !== r.nextmaintenance) found.push(`${r.applicationno}: ${t("AST_MON_NEXT")} ${fmtDate(o.nextmaintenance)} → ${fmtDate(r.nextmaintenance)}`);
            if (found.length && found[found.length - 1].startsWith(r.applicationno)) marks[r.applicationno] = 1;
          });
          if (found.length) {
            setChanges((c) => [...found.map((f) => ({ at: now.toLocaleTimeString(), text: f })), ...c].slice(0, 30));
            setFlash(marks);
            setTimeout(() => setFlash({}), 6000);
          }
        }
        prev.current = Object.fromEntries(data.map((r) => [r.applicationno, r]));
        setRows(data);
        setUpdated(now);
        setError(null);
      })
      .catch((e) => setError(e.message));
  };

  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (!live) return undefined;
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id);
  }, [live]);

  const wrap = { padding: "8px 16px 40px" };
  if (!rows && !error) return <div style={wrap}>{t("AST_DASH_LOADING")}</div>;

  const list = rows || [];
  const count = (f) => list.filter(f).length;
  const filters = [
    ["ALL", t("AST_MON_ALL"), list.length, "#0b0c0c", () => true],
    ["IN_USE", t("AST_MON_IN_USE"), count((r) => r.usage === "IN_USE"), USAGE_COLORS.IN_USE, (r) => r.usage === "IN_USE"],
    ["REPAIRED", t("AST_MON_REPAIRED"), count((r) => r.usage === "REPAIRED"), USAGE_COLORS.REPAIRED, (r) => r.usage === "REPAIRED"],
    ["OVERDUE", t("AST_MON_OVERDUE"), count((r) => r.maintstate === "OVERDUE"), MAINT_COLORS.OVERDUE, (r) => r.maintstate === "OVERDUE"],
    ["DUE_SOON", t("AST_MON_DUE_SOON"), count((r) => r.maintstate === "DUE_SOON"), MAINT_COLORS.DUE_SOON, (r) => r.maintstate === "DUE_SOON"],
    ["NO_SCHEDULE", t("AST_MON_NO_SCHEDULE"), count((r) => r.maintstate === "NO_SCHEDULE"), "#505a5f", (r) => r.maintstate === "NO_SCHEDULE"],
    ["DISPOSED", t("AST_MON_DISPOSED"), count((r) => r.maintstate === "DISPOSED"), "#505a5f", (r) => r.maintstate === "DISPOSED"],
  ];
  const active = filters.find((f) => f[0] === filter) || filters[0];
  const shown = list.filter(active[4]);

  return (
    <div style={wrap}>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12, margin: "8px 0 4px" }}>
        <h2 style={{ margin: 0 }}>{t("AST_MONITOR")}</h2>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
          <span style={{ width: 10, height: 10, borderRadius: 5, background: live && !error ? "#00703c" : "#d4351c", display: "inline-block" }} />
          {t("AST_MON_LIVE")}
        </span>
        <button type="button" onClick={load} style={{ padding: "4px 12px", cursor: "pointer" }}>{t("AST_MON_REFRESH")}</button>
        <span style={{ fontSize: 12, color: "#505a5f" }}>{updated ? `${t("AST_MON_UPDATED")} ${updated.toLocaleTimeString()}` : ""}</span>
      </div>
      <div style={{ color: "#505a5f", fontSize: 12, marginBottom: 12 }}>{t("AST_MON_NOTE")}</div>
      {error ? <div style={{ color: "#d4351c", marginBottom: 8 }}>{t("AST_DASH_ERROR")}: {error}</div> : null}

      <div style={{ marginBottom: 6 }}>
        {filters.map((f) => (
          <Chip key={f[0]} label={f[1]} count={f[2]} color={f[3]} active={filter === f[0]} onClick={() => setFilter(f[0])} />
        ))}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-start" }}>
        <div style={{ flex: "3 1 620px", background: "#fff", borderRadius: 8, padding: 14, boxShadow: "0 1px 4px rgba(0,0,0,.12)", overflowX: "auto" }}>
          <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "2px solid #d6d7d9" }}>
                <th style={{ padding: 6 }}>{t("AST_DASH_ASSET")}</th><th>{t("AST_MON_NAME")}</th><th>{t("AST_MON_USAGE")}</th>
                <th>{t("AST_MON_LAST")}</th><th>{t("AST_MON_NEXT")}</th><th>{t("AST_MON_MAINT")}</th><th style={{ textAlign: "right" }}>{t("AST_DASH_BOOK_VALUE")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.applicationno} style={{ borderBottom: "1px solid #eef0f3", background: flash[r.applicationno] ? "#fff4cc" : "transparent", transition: "background 1s" }}>
                  <td style={{ padding: 6, whiteSpace: "nowrap" }}>{r.applicationno}</td>
                  <td>{r.assetname}<div style={{ fontSize: 11, color: "#505a5f" }}>{t(r.parentcategory)} · {t(r.department)}</div></td>
                  <td><Badge text={tv("AST_MON_V_", r.usage)} color={USAGE_COLORS[r.usage] || "#505a5f"} /></td>
                  <td>{fmtDate(r.lastmaintenance)}</td>
                  <td>{fmtDate(r.nextmaintenance)}{r.cycle ? <div style={{ fontSize: 11, color: "#505a5f" }}>{tv("AST_MON_V_", r.cycle)}</div> : null}</td>
                  <td><Badge text={tv("AST_MON_V_", r.maintstate)} color={MAINT_COLORS[r.maintstate] || "#505a5f"} /></td>
                  <td style={{ textAlign: "right" }}>{inr(r.bookvalue)}</td>
                </tr>
              ))}
              {shown.length === 0 ? <tr><td colSpan={8} style={{ padding: 8 }}>{t("AST_DASH_NO_DATA")}</td></tr> : null}
            </tbody>
          </table>
        </div>
        <div style={{ flex: "1 1 260px", background: "#fff", borderRadius: 8, padding: 14, boxShadow: "0 1px 4px rgba(0,0,0,.12)" }}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>{t("AST_MON_CHANGES")}</div>
          {changes.length === 0 ? <div style={{ fontSize: 13, color: "#505a5f" }}>{t("AST_MON_NO_CHANGES")}</div> : null}
          {changes.map((c, i) => (
            <div key={i} style={{ fontSize: 12, borderBottom: "1px solid #eef0f3", padding: "5px 0" }}>
              <span style={{ color: "#505a5f" }}>{c.at}</span> {c.text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default LocalAssetMonitor;
