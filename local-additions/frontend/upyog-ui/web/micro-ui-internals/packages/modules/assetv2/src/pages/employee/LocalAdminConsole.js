// LOCAL ADDITION (not part of upstream UPYOG): Users and Roles console for the Asset Administrator.
// Talks to the local admin API in the gateway stand-in (runtime/gateway/local-admin.js) through /local-admin/*.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

const PRIMARY = "#5a1166";
const CSS = `
.adm{max-width:1100px;margin:0 auto;padding:0 8px 40px;font-family:Roboto,sans-serif;color:#0b0c0c}
.adm *{box-sizing:border-box}
.adm h1{font-family:"Roboto Condensed",Roboto,sans-serif;font-size:32px;margin:6px 0 4px}
.adm .sub{color:#505a5f;margin:0 0 16px;font-size:15px}
.adm-tabs{display:flex;gap:6px;margin-bottom:16px;border-bottom:2px solid #e3e3e3}
.adm-tab{background:none;border:0;border-bottom:4px solid transparent;margin-bottom:-2px;padding:10px 18px;font-size:16px;font-weight:600;color:#505a5f;cursor:pointer}
.adm-tab.on{color:${PRIMARY};border-bottom-color:${PRIMARY}}
.adm-card{background:#fff;border:1px solid #d6d5d4;border-radius:8px;padding:18px;margin-bottom:18px}
.adm-card h2{font-family:"Roboto Condensed",Roboto,sans-serif;font-size:22px;margin:0 0 12px}
.adm-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px 20px}
.adm-fld label{display:block;font-weight:600;margin-bottom:5px}
.adm-fld .req{color:#d4351c}
.adm-fld input,.adm-fld select,.adm-fld textarea{width:100%;border:1px solid #505a5f;height:42px;padding:0 10px;font-size:16px;background:#fff}
.adm-fld textarea{height:70px;padding:8px 10px}
.adm-fld .hint{font-size:13px;color:#505a5f;margin-top:4px}
.adm-roles{display:flex;flex-wrap:wrap;gap:8px 18px}
.adm-roles input[type=checkbox]{width:18px;height:18px;min-width:18px;margin:3px 0 0;padding:0}
.adm-roles label{font-weight:400;display:flex;gap:6px;align-items:flex-start;max-width:320px}
.adm-btn{background:${PRIMARY};color:#fff;border:1px solid ${PRIMARY};height:40px;padding:0 20px;font-size:16px;font-weight:500;cursor:pointer}
.adm-btn.sec{background:#fff;color:${PRIMARY}}
.adm-btn.sm{height:30px;padding:0 12px;font-size:14px}
.adm-btn.danger{background:#fff;color:#d4351c;border-color:#d4351c}
.adm-btn:disabled{opacity:.5;cursor:default}
.adm-tbl{width:100%;border-collapse:collapse;font-size:15px}
.adm-tbl th{text-align:left;background:#f4f1f5;padding:10px;border-bottom:2px solid #d6d5d4;white-space:nowrap}
.adm-tbl td{padding:10px;border-bottom:1px solid #e3e3e3;vertical-align:top}
.adm-chip{display:inline-block;background:#efe6f1;color:${PRIMARY};border-radius:12px;padding:2px 10px;font-size:13px;margin:2px 4px 2px 0}
.adm-chip.custom{background:#fff4d6;color:#7a5a00}
.adm-on{color:#00703c;font-weight:600}.adm-off{color:#d4351c;font-weight:600}
.adm-msg{padding:12px 14px;border-left:6px solid;margin-bottom:14px;font-size:15px}
.adm-msg.ok{background:#e7f4ec;border-color:#00703c}.adm-msg.err{background:#fbe9e7;border-color:#d4351c}.adm-msg.warn{background:#fff4d6;border-color:#b58100}
.adm-pw{font-family:Consolas,monospace;font-size:20px;font-weight:700;background:#fff;border:1px dashed ${PRIMARY};padding:4px 10px;display:inline-block;margin:6px 8px 0 0}
.adm-actions{display:flex;gap:6px;flex-wrap:wrap}
.adm-scroll{overflow-x:auto}
@media (max-width:760px){.adm-grid{grid-template-columns:1fr}.adm h1{font-size:26px}}
`;

async function call(path, body) {
  const token = Digit.UserService.getUser()?.access_token;
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "auth-token": token }, body: JSON.stringify({ RequestInfo: { authToken: token }, ...(body || {}) }) });
  let j = null;
  try { j = await r.json(); } catch (e) { /* empty */ }
  if (!r.ok) throw new Error(j?.Errors?.[0]?.message || ("Request failed (" + r.status + ")"));
  return j;
}

const Fld = ({ label, req, hint, children }) => (
  <div className="adm-fld">
    <label>{label}{req ? <span className="req"> *</span> : <span style={{ fontWeight: 400, color: "#505a5f" }}> (Optional)</span>}</label>
    {children}
    {hint ? <div className="hint">{hint}</div> : null}
  </div>
);

const RolePicker = ({ roles, value, onChange, disabledCodes = [] }) => (
  <div className="adm-roles">
    {roles.map((r) => (
      <label key={r.code} title={r.description}>
        <input
          type="checkbox"
          checked={value.includes(r.code)}
          disabled={disabledCodes.includes(r.code)}
          onChange={(e) => onChange(e.target.checked ? [...value, r.code] : value.filter((x) => x !== r.code))}
        />
        <span><b>{r.name}</b>{r.custom ? " (custom)" : ""}<br /><span style={{ fontSize: 13, color: "#505a5f" }}>{r.description}</span></span>
      </label>
    ))}
  </div>
);

const LocalAdminConsole = () => {
  const { t, i18n } = useTranslation();
  const T = (k, d) => d; // this local page is English only
  const [tab, setTab] = useState("users");
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [copyable, setCopyable] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [secret, setSecret] = useState(null); // {userName, tempPassword, what}
  const [busy, setBusy] = useState(false);
  const me = Digit.UserService.getUser()?.info;

  const [nu, setNu] = useState({ name: "", userName: "", mobileNumber: "", emailId: "", tempPassword: "", roles: [] });
  const [edit, setEdit] = useState(null); // {uuid, userName, roles}
  const [nr, setNr] = useState({ name: "", code: "ASSET_", description: "", copyFrom: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const j = await call("/local-admin/users/_search");
      setUsers(j.users || []); setRoles(j.roles || []);
      const r = await call("/local-admin/roles/_search"); setCopyable(r.copyable || []); setRoles(r.roles || []);
    } catch (e) { setMsg({ t: "err", m: e.message }); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn, okMsg) => {
    setBusy(true); setMsg(null);
    try { const out = await fn(); if (okMsg) setMsg({ t: "ok", m: okMsg }); await load(); return out; }
    catch (e) { setMsg({ t: "err", m: e.message }); return null; }
    finally { setBusy(false); }
  };

  const createUser = async (e) => {
    e.preventDefault();
    const out = await run(() => call("/local-admin/users/_create", { ...nu, tempPassword: nu.tempPassword || undefined, emailId: nu.emailId || undefined }));
    if (out) {
      setSecret({ userName: out.userName, tempPassword: out.tempPassword, what: "created" });
      setNu({ name: "", userName: "", mobileNumber: "", emailId: "", tempPassword: "", roles: [] });
    }
  };
  const resetPw = async (u) => {
    if (!window.confirm(T("AST_ADM_CONFIRM_RESET", "Set a new temporary password for ") + u.userName + "? The old password will stop working.")) return;
    const out = await run(() => call("/local-admin/users/_reset-password", { uuid: u.uuid }));
    if (out) setSecret({ userName: out.userName, tempPassword: out.tempPassword, what: "reset" });
  };
  const toggle = async (u) => {
    if (u.active && !window.confirm(T("AST_ADM_CONFIRM_DISABLE", "Disable ") + u.userName + "? They will not be able to use the system until you enable them again.")) return;
    await run(() => call("/local-admin/users/_update", { uuid: u.uuid, active: !u.active }), u.active ? "User disabled." : "User enabled.");
  };
  const saveRoles = async () => {
    const ok = await run(() => call("/local-admin/users/_update", { uuid: edit.uuid, roles: edit.roles }), "Roles updated for " + edit.userName + ". They take effect the next time that user signs in.");
    if (ok !== null) setEdit(null);
  };
  const createRole = async (e) => {
    e.preventDefault();
    const out = await run(() => call("/local-admin/roles/_create", nr));
    if (out) {
      setMsg({ t: "warn", m: "Role " + out.code + " created with " + out.permissionsCopied + " permissions copied from " + out.copiedFrom + ". The access services are restarting; the new role can be given to users after about 2 minutes (this page may show errors until then)." });
      setNr({ name: "", code: "ASSET_", description: "", copyFrom: "" });
    }
  };

  const adminCount = useMemo(() => users.filter((u) => u.roles.includes("ASSET_ADMINISTRATOR") && u.active).length, [users]);

  return (
    <div className="adm">
      <style>{CSS}</style>
      <h1>{T("AST_ADM_TITLE", "Users and Roles")}</h1>
      <p className="sub">{T("AST_ADM_SUB", "Create users, give them roles, set temporary passwords and create new roles. Only Asset Administrators can see this page.")}</p>

      {msg ? <div className={"adm-msg " + msg.t}>{msg.m}</div> : null}
      {secret ? (
        <div className="adm-msg warn">
          <b>{secret.what === "created" ? "User created." : "Password reset."}</b> Give this temporary password to <b>{secret.userName}</b> now — it will not be shown again:<br />
          <span className="adm-pw">{secret.tempPassword}</span>
          <button type="button" className="adm-btn sec sm" onClick={() => navigator.clipboard?.writeText(secret.tempPassword)}>Copy</button>{" "}
          <button type="button" className="adm-btn sec sm" onClick={() => setSecret(null)}>Done</button>
          <div style={{ marginTop: 6, fontSize: 14 }}>The user can change it any time from <b>Edit Profile</b> after signing in.</div>
        </div>
      ) : null}

      <div className="adm-tabs">
        <button type="button" className={"adm-tab" + (tab === "users" ? " on" : "")} onClick={() => setTab("users")}>{T("AST_ADM_TAB_USERS", "Users")} ({users.length})</button>
        <button type="button" className={"adm-tab" + (tab === "roles" ? " on" : "")} onClick={() => setTab("roles")}>{T("AST_ADM_TAB_ROLES", "Roles")} ({roles.length})</button>
      </div>

      {tab === "users" ? (
        <>
          <div className="adm-card">
            <h2>{T("AST_ADM_ADD_USER", "Add a user")}</h2>
            <form onSubmit={createUser}>
              <div className="adm-grid">
                <Fld label="Full name" req><input value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} maxLength={60} required /></Fld>
                <Fld label="Login ID" req hint="4 to 30 characters; letters, digits, . _ - ; starts with a letter. Cannot be changed later."><input value={nu.userName} onChange={(e) => setNu({ ...nu, userName: e.target.value.replace(/\s/g, "") })} maxLength={30} required /></Fld>
                <Fld label="Mobile number" req><input value={nu.mobileNumber} inputMode="numeric" onChange={(e) => setNu({ ...nu, mobileNumber: e.target.value.replace(/\D/g, "").slice(0, 10) })} required /></Fld>
                <Fld label="Email"><input type="email" value={nu.emailId} onChange={(e) => setNu({ ...nu, emailId: e.target.value })} /></Fld>
                <Fld label="Temporary password" hint="Leave empty to generate one. 8 to 15 characters with a capital letter, a small letter, a digit and one of @ # %"><input value={nu.tempPassword} onChange={(e) => setNu({ ...nu, tempPassword: e.target.value.replace(/\s/g, "") })} maxLength={15} autoComplete="off" /></Fld>
              </div>
              <div className="adm-fld" style={{ marginTop: 14 }}>
                <label>Roles<span className="req"> *</span></label>
                <RolePicker roles={roles} value={nu.roles} onChange={(r) => setNu({ ...nu, roles: r })} />
                <div className="hint">Every user also gets the basic Employee role automatically. To make another administrator, tick <b>Asset Administrator</b>.</div>
              </div>
              <div style={{ marginTop: 16 }}><button className="adm-btn" type="submit" disabled={busy || !nu.roles.length}>{busy ? "Please wait…" : "Create user"}</button></div>
            </form>
          </div>

          <div className="adm-card">
            <h2>{T("AST_ADM_ALL_USERS", "All users")}</h2>
            {loading ? <p>Loading…</p> : (
              <div className="adm-scroll">
                <table className="adm-tbl">
                  <thead><tr><th>Login ID</th><th>Name</th><th>Mobile</th><th>Roles</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>
                    {users.map((u) => {
                      const self = u.uuid === me?.uuid;
                      return (
                        <React.Fragment key={u.uuid}>
                          <tr>
                            <td><b>{u.userName}</b>{self ? " (you)" : ""}</td>
                            <td>{u.name}</td>
                            <td>{u.mobileNumber}</td>
                            <td>{u.roleNames.length ? u.roleNames.map((n) => <span className="adm-chip" key={n}>{n}</span>) : "—"}</td>
                            <td className={u.active ? "adm-on" : "adm-off"}>{u.active ? "Active" : "Disabled"}</td>
                            <td>
                              <div className="adm-actions">
                                <button type="button" className="adm-btn sec sm" disabled={busy} onClick={() => setEdit({ uuid: u.uuid, userName: u.userName, roles: u.roles })}>Change roles</button>
                                <button type="button" className="adm-btn sec sm" disabled={busy} onClick={() => resetPw(u)}>Reset password</button>
                                {!self ? <button type="button" className={"adm-btn sm " + (u.active ? "danger" : "sec")} disabled={busy} onClick={() => toggle(u)}>{u.active ? "Disable" : "Enable"}</button> : null}
                              </div>
                            </td>
                          </tr>
                          {edit && edit.uuid === u.uuid ? (
                            <tr><td colSpan={6} style={{ background: "#faf7fb" }}>
                              <b>Roles for {u.userName}</b>
                              <div style={{ margin: "10px 0" }}><RolePicker roles={roles} value={edit.roles} onChange={(r) => setEdit({ ...edit, roles: r })} disabledCodes={self ? ["ASSET_ADMINISTRATOR"] : []} /></div>
                              {u.roles.includes("ASSET_ADMINISTRATOR") && !edit.roles.includes("ASSET_ADMINISTRATOR") && adminCount <= 1 ? <div className="adm-msg err">This is the last active administrator. Make someone else an administrator first.</div> : null}
                              <button type="button" className="adm-btn sm" disabled={busy || !edit.roles.length || (u.roles.includes("ASSET_ADMINISTRATOR") && !edit.roles.includes("ASSET_ADMINISTRATOR") && adminCount <= 1)} onClick={saveRoles}>Save roles</button>{" "}
                              <button type="button" className="adm-btn sec sm" onClick={() => setEdit(null)}>Cancel</button>
                            </td></tr>
                          ) : null}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="adm-card">
            <h2>{T("AST_ADM_ADD_ROLE", "Create a new role")}</h2>
            <p className="sub" style={{ marginTop: -4 }}>A new role starts with the same permissions (menu items and system access) as the existing role you copy it from. The role code must begin with ASSET_.</p>
            <form onSubmit={createRole}>
              <div className="adm-grid">
                <Fld label="Role name" req><input value={nr.name} onChange={(e) => setNr({ ...nr, name: e.target.value })} maxLength={60} required /></Fld>
                <Fld label="Role code" req hint="Capital letters, digits and underscores, e.g. ASSET_FIELD_OFFICER"><input value={nr.code} onChange={(e) => setNr({ ...nr, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "") })} maxLength={45} required /></Fld>
                <Fld label="Copy permissions from" req>
                  <select value={nr.copyFrom} onChange={(e) => setNr({ ...nr, copyFrom: e.target.value })} required>
                    <option value="">Select</option>
                    {copyable.map((c) => <option key={c} value={c}>{(roles.find((r) => r.code === c) || {}).name || c}</option>)}
                  </select>
                </Fld>
                <Fld label="Description"><textarea value={nr.description} onChange={(e) => setNr({ ...nr, description: e.target.value })} maxLength={200} /></Fld>
              </div>
              <div style={{ marginTop: 16 }}><button className="adm-btn" type="submit" disabled={busy || !nr.copyFrom || nr.code.length < 8 || nr.name.trim().length < 3}>{busy ? "Please wait…" : "Create role"}</button></div>
            </form>
          </div>
          <div className="adm-card">
            <h2>{T("AST_ADM_ALL_ROLES", "All roles")}</h2>
            <div className="adm-scroll">
              <table className="adm-tbl">
                <thead><tr><th>Role</th><th>Code</th><th>What it allows</th><th>Type</th></tr></thead>
                <tbody>
                  {roles.map((r) => (
                    <tr key={r.code}>
                      <td><b>{r.name}</b><div style={{ fontSize: 13, color: "#505a5f" }}>{r.description}</div></td>
                      <td style={{ fontFamily: "Consolas,monospace", fontSize: 13 }}>{r.code}</td>
                      <td>{r.menu.length ? r.menu.map((m) => <span className="adm-chip" key={m}>{m}</span>) : <span style={{ color: "#505a5f" }}>No menu items</span>}<div style={{ fontSize: 13, color: "#505a5f" }}>{r.apiPermissions} system permissions</div></td>
                      <td>{r.custom ? <span className="adm-chip custom">Custom (from {r.copiedFrom})</span> : <span className="adm-chip">Built in</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default LocalAdminConsole;
