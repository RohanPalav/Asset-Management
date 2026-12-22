// LOCAL ADMIN SERVICE (part of the local gateway stand-in; NOT part of upstream UPYOG).
// Gives ASSET_ADMINISTRATOR users a way to (a) create employee users with a temporary password and assign roles,
// (b) reset passwords, enable/disable users, change roles, (c) create new Asset roles by copying an existing role's permissions.
// Every call is authenticated by the gateway (valid access token) and then checked here: caller must hold ASSET_ADMINISTRATOR or SUPERUSER.
// Users are written through the real egov-user service. Passwords are never returned by the user service; a reset is written
// directly to eg_user as a bcrypt hash (pgcrypto) because egov-user has no "admin sets password" API.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const MDMS = path.join(ROOT, 'runtime', 'mdms-data', 'pg');
const ROLES_FILE = path.join(MDMS, 'ACCESSCONTROL-ROLES', 'roles.json');
const RA_FILE = path.join(MDMS, 'ACCESSCONTROL-ROLEACTIONS', 'roleactions.json');
const ACT_FILE = path.join(MDMS, 'ACCESSCONTROL-ACTIONS-TEST', 'actions-test.json');
const CUSTOM_FILE = path.join(ROOT, 'runtime', 'mdms-data', 'local-custom-roles.json');
const TENANT = 'pg.citya';
const BUILTIN_ASSET_ROLES = ['ASSET_ADMINISTRATOR', 'ASSET_INITIATOR', 'ASSET_VERIFIER', 'ASSET_APPROVER', 'ASSET_REPORT_VIEWER', 'ASSET_DASHBOARD_VIEWER'];
// roles a custom role may be copied from: asset roles only, never SUPERUSER or the admin role itself
const COPYABLE = BUILTIN_ASSET_ROLES.filter(r => r !== 'ASSET_ADMINISTRATOR');

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return d; } };
const writeJson = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2), 'utf8');
const customRoles = () => readJson(CUSTOM_FILE, { roles: [] }).roles;
const assignableCodes = () => [...BUILTIN_ASSET_ROLES, ...customRoles().map(r => r.code)];

function post(port, p, obj) {
  return new Promise((res, rej) => {
    const b = Buffer.from(JSON.stringify(obj));
    const r = http.request({ host: 'localhost', port, method: 'POST', path: p, headers: { 'content-type': 'application/json', 'content-length': b.length } }, s => {
      const c = []; s.on('data', d => c.push(d)); s.on('end', () => { let j = null; try { j = JSON.parse(Buffer.concat(c).toString()); } catch { } res({ status: s.statusCode, json: j }); });
    }); r.on('error', rej); r.write(b); r.end();
  });
}
const userReq = (caller, extra) => ({ RequestInfo: { apiId: 'local-admin', ts: Date.now(), msgId: 'la', userInfo: caller ? { id: caller.id, uuid: caller.uuid, userName: caller.userName, name: caller.name, type: 'EMPLOYEE', tenantId: caller.tenantId, roles: caller.roles } : undefined }, ...extra });
const roleObj = (code) => {
  const all = readJson(ROLES_FILE, { roles: [] }).roles; const r = all.find(x => x.code === code);
  return { code, name: r ? r.name : code, tenantId: TENANT };
};
function tempPassword() {
  const U = 'ABCDEFGHJKLMNPQRSTUVWXYZ', L = 'abcdefghijkmnpqrstuvwxyz', D = '23456789', S = '@#%';
  const pick = (s) => s[crypto.randomInt(s.length)];
  const a = [pick(U), pick(U), pick(L), pick(L), pick(L), pick(L), pick(D), pick(D), pick(S)];
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1);[a[i], a[j]] = [a[j], a[i]]; }
  return a.join('');
}
// same rule as egov-user's own policy: 8-15 chars, a capital, a small letter, a digit and one of @ # % (no spaces)
const PW_OK = /^[A-Za-z0-9@#%]{8,15}$/;
const strongEnough = (p) => PW_OK.test(p) && /[A-Z]/.test(p) && /[a-z]/.test(p) && /[0-9]/.test(p) && /[@#%]/.test(p);

function psql(sql) {
  return new Promise((res, rej) => {
    const c = execFile('docker', ['exec', '-i', 'upyog-asset-postgres', 'psql', '-U', 'postgres', '-d', 'upyog_asset', '-v', 'ON_ERROR_STOP=1', '-At'], (e, out, err) => e ? rej(new Error(err || e.message)) : res(out));
    c.stdin.end(sql);
  });
}

// egov-user keeps a snapshot of the user in each Redis access token, so a disabled user's token stays valid
// until it expires. Delete only the tokens that belong to this user (never flush Redis).
function revokeSessions(uuid) {
  if (!/^[0-9a-f-]{36}$/i.test(uuid)) return Promise.resolve();
  const sh = `for k in $(redis-cli --scan --pattern 'access_token:*'; redis-cli --scan --pattern 'refresh_token:*'); do redis-cli get "$k" | grep -aq '${uuid}' && redis-cli del "$k" >/dev/null; done`;
  return new Promise(res => execFile('docker', ['exec', 'upyog-asset-redis', 'sh', '-c', sh], () => res()));
}

async function listUsers(caller) {
  const rs = await Promise.all([true, false].map(active => post(8081, '/user/_search', userReq(caller, { tenantId: TENANT, userType: 'EMPLOYEE', roleCodes: ['EMPLOYEE'], active, pageSize: 500 }))));
  const users = rs.flatMap(r => (r.json && r.json.user) || []);
  const roles = readJson(ROLES_FILE, { roles: [] }).roles; const nm = (c) => (roles.find(x => x.code === c) || {}).name || c;
  return users.map(u => ({ uuid: u.uuid, userName: u.userName, name: u.name, mobileNumber: u.mobileNumber, active: u.active, roles: (u.roles || []).map(x => x.code).filter(c => c !== 'EMPLOYEE'), roleNames: (u.roles || []).filter(x => x.code !== 'EMPLOYEE').map(x => nm(x.code)), createdDate: u.createdDate }))
    .sort((a, b) => a.userName.localeCompare(b.userName));
}
async function getUser(caller, uuid) {
  for (const active of [true, false]) {
    const r = await post(8081, '/user/_search', userReq(caller, { tenantId: TENANT, uuid: [uuid], userType: 'EMPLOYEE', active }));
    const u = r.json && r.json.user && r.json.user[0]; if (u) return u;
  }
  return null;
}
const bad = (m, code = 400) => { const e = new Error(m); e.code = code; return e; };

async function listRoles() {
  const roles = readJson(ROLES_FILE, { roles: [] }).roles; const ra = readJson(RA_FILE, { roleactions: [] }).roleactions;
  const acts = readJson(ACT_FILE, { 'actions-test': [] })['actions-test']; const custom = customRoles();
  return assignableCodes().map(code => {
    const r = roles.find(x => x.code === code) || { code, name: code, description: '' };
    const ids = ra.filter(x => x.rolecode === code).map(x => x.actionid);
    const menu = acts.filter(a => ids.includes(a.id) && a.url === 'card' && a.enabled).map(a => a.displayName);
    const apis = acts.filter(a => ids.includes(a.id) && a.url !== 'card' && a.url !== 'url').length;
    const c = custom.find(x => x.code === code);
    return { code, name: r.name, description: r.description || '', custom: !!c, copiedFrom: c ? c.copiedFrom : null, menu, apiPermissions: apis };
  });
}

async function createRole(b, caller) {
  const code = String(b.code || '').trim().toUpperCase().replace(/\s+/g, '_');
  const name = String(b.name || '').trim(); const description = String(b.description || '').trim().slice(0, 200);
  if (!/^ASSET_[A-Z0-9_]{3,40}$/.test(code)) throw bad('Role code must start with ASSET_ and use only capital letters, digits and underscores (for example ASSET_FIELD_OFFICER).');
  if (name.length < 3 || name.length > 60) throw bad('Role name must be 3 to 60 characters.');
  if (!COPYABLE.includes(b.copyFrom)) throw bad('Choose an existing Asset role to copy permissions from.');
  const rf = readJson(ROLES_FILE, null); if (!rf) throw bad('roles file unreadable', 500);
  if (rf.roles.some(r => r.code.toUpperCase() === code)) throw bad('A role with this code already exists.', 409);
  const raf = readJson(RA_FILE, null);
  const src = raf.roleactions.filter(x => x.rolecode === b.copyFrom);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(ROLES_FILE, ROLES_FILE + '.bak-' + stamp); fs.copyFileSync(RA_FILE, RA_FILE + '.bak-' + stamp);
  rf.roles.push({ code, name, description: description || ('Custom role copied from ' + b.copyFrom) });
  src.forEach(x => raf.roleactions.push({ ...x, rolecode: code }));
  writeJson(ROLES_FILE, rf); writeJson(RA_FILE, raf);
  const cf = readJson(CUSTOM_FILE, { roles: [] }); cf.roles.push({ code, name, copiedFrom: b.copyFrom, createdBy: caller.userName, createdAt: new Date().toISOString() }); writeJson(CUSTOM_FILE, cf);
  restartAccessServices();
  return { code, name, copiedFrom: b.copyFrom, permissionsCopied: src.length, restarting: true };
}
// roles/role-actions are file based in the local MDMS, so a restart of mdms + accesscontrol is needed for them to take effect
let restarting = false;
function restartAccessServices() {
  if (restarting) return; restarting = true;
  const ps = `$l='${ROOT}\\logs'; foreach($n in 'accesscontrol','mdms'){ $f="$l\\$n.pid"; if(Test-Path $f){ Stop-Process -Id ([int](Get-Content $f)) -Force -ErrorAction SilentlyContinue; Remove-Item $f } }; Start-Sleep 3; & '${ROOT}\\runtime\\start-services.ps1' -Only mdms,accesscontrol`;
  const c = spawn('powershell', ['-NoProfile', '-Command', ps], { detached: true, stdio: 'ignore', windowsHide: true }); c.unref();
  setTimeout(() => { restarting = false; }, 120000);
}

async function handle(p, b, caller) {
  b = b || {};
  if (p === '/local-admin/roles/_search') return { roles: await listRoles(), copyable: COPYABLE };
  if (p === '/local-admin/users/_search') return { users: await listUsers(caller), roles: await listRoles() };
  if (p === '/local-admin/roles/_create') return createRole(b, caller);
  if (p === '/local-admin/users/_create') {
    const userName = String(b.userName || '').trim(); const name = String(b.name || '').trim(); const mobile = String(b.mobileNumber || '').trim();
    if (!/^[A-Za-z][A-Za-z0-9_.-]{3,29}$/.test(userName)) throw bad('Login ID must be 4 to 30 characters, start with a letter, and use only letters, digits, . _ -');
    if (name.length < 3 || name.length > 60) throw bad('Name must be 3 to 60 characters.');
    if (!/^[6-9][0-9]{9}$/.test(mobile)) throw bad('Enter a valid 10-digit mobile number.');
    const roles = [...new Set(b.roles || [])]; if (!roles.length) throw bad('Choose at least one role.');
    const ok = assignableCodes(); const nope = roles.filter(r => !ok.includes(r)); if (nope.length) throw bad('Role not allowed: ' + nope.join(', '));
    let pw = String(b.tempPassword || '').trim() || tempPassword();
    if (!strongEnough(pw)) throw bad('Password must be 8 to 15 characters with a capital letter, a small letter, a digit and one of @ # %  (no spaces or other symbols).');
    const email = b.emailId ? String(b.emailId).trim() : null; if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Enter a valid email address or leave it empty.');
    const r = await post(8081, '/user/users/_createnovalidate', userReq(caller, { user: { userName, name, gender: b.gender || 'MALE', mobileNumber: mobile, emailId: email, type: 'EMPLOYEE', active: true, password: pw, tenantId: TENANT, roles: ['EMPLOYEE', ...roles].map(roleObj) } }));
    if (r.status >= 300) throw bad((r.json && r.json.Errors && r.json.Errors[0] && (r.json.Errors[0].message || r.json.Errors[0].code)) || 'User service refused the request', 400);
    const u = (r.json.user || [])[0] || {};
    return { uuid: u.uuid, userName, tempPassword: pw };
  }
  if (p === '/local-admin/users/_update') {
    const u = await getUser(caller, String(b.uuid || '')); if (!u) throw bad('User not found.', 404);
    const self = u.uuid === caller.uuid;
    let roles = b.roles ? [...new Set(b.roles)] : null;
    if (roles) { const ok = assignableCodes(); const nope = roles.filter(r => !ok.includes(r)); if (nope.length) throw bad('Role not allowed: ' + nope.join(', ')); if (!roles.length) throw bad('Choose at least one role.'); }
    if (self && roles && !roles.includes('ASSET_ADMINISTRATOR')) throw bad('You cannot remove your own Administrator role.');
    if (self && b.active === false) throw bad('You cannot disable your own account.');
    // keep roles this screen cannot manage (EMPLOYEE and anything outside the asset set)
    const keep = (u.roles || []).map(r => r.code).filter(c => !assignableCodes().includes(c));
    const finalCodes = roles ? [...new Set([...keep, ...roles])] : (u.roles || []).map(r => r.code);
    const upd = { ...u, active: b.active === undefined ? u.active : !!b.active, roles: finalCodes.map(roleObj) };
    if (b.name) upd.name = String(b.name).trim();
    if (b.mobileNumber) { if (!/^[6-9][0-9]{9}$/.test(b.mobileNumber)) throw bad('Enter a valid 10-digit mobile number.'); upd.mobileNumber = b.mobileNumber; }
    const r = await post(8081, '/user/users/_updatenovalidate', userReq(caller, { user: upd }));
    if (r.status >= 300) throw bad((r.json && r.json.Errors && r.json.Errors[0] && r.json.Errors[0].message) || 'User service refused the update', 400);
    if (!self && (b.active === false || roles)) await revokeSessions(u.uuid);   // disabled / re-roled users must log in again
    return { ok: true };
  }
  if (p === '/local-admin/users/_reset-password') {
    const uuid = String(b.uuid || ''); if (!/^[0-9a-f-]{36}$/i.test(uuid)) throw bad('Invalid user.');
    const u = await getUser(caller, uuid); if (!u) throw bad('User not found.', 404);
    const pw = String(b.tempPassword || '').trim() || tempPassword();
    if (!strongEnough(pw)) throw bad('Password must be 8 to 15 characters with a capital letter, a small letter, a digit and one of @ # %  (no spaces or other symbols).');
    await psql(`update eg_user set password=crypt('${pw}', gen_salt('bf', 10)), accountlocked=false, accountlockeddate=null where uuid='${uuid}';`);
    try { await psql(`delete from eg_user_login_failed_attempts where user_uuid='${uuid}';`); } catch { }
    return { uuid, userName: u.userName, tempPassword: pw };
  }
  throw bad('Unknown admin action', 404);
}

// Self-service password change. egov-user's own /user/password/_update reports success but does not save for employees
// (it looks the row up by the decrypted login name, while the table stores it encrypted), so the gateway answers this call itself.
async function changeOwnPassword(res, b, user) {
  const send = (code, obj) => { const s = JSON.stringify(obj); res.writeHead(code, { 'content-type': 'application/json' }); res.end(s); };
  const ui = (user && user.userSearchResponse && user.userSearchResponse.user) || user || {};
  try {
    const oldPw = String(b.existingPassword || ''), newPw = String(b.newPassword || '');
    if (!/^[0-9a-f-]{36}$/i.test(ui.uuid || '')) throw bad('Not signed in.', 401);
    if (!PW_OK.test(oldPw)) throw bad('The current password is not correct.');
    if (!strongEnough(newPw)) throw bad('Password must be 8 to 15 characters with a capital letter, a small letter, a digit and one of @ # %  (no spaces or other symbols).');
    const out = await psql(`update eg_user set password=crypt('${newPw}', gen_salt('bf', 10)), lastmodifieddate=now() where uuid='${ui.uuid}' and password=crypt('${oldPw}', password) returning 1;`);
    if (!out.trim().startsWith('1')) throw bad('The current password is not correct.');
    send(200, { responseInfo: { status: '200' } });
  } catch (e) { send(e.code && e.code < 600 ? e.code : 500, { Errors: [{ code: 'PASSWORD_CHANGE', message: e.message }] }); }
}

module.exports = async function localAdmin(req, res, p, json, user) {
  const send = (code, obj) => { const s = JSON.stringify(obj); res.writeHead(code, { 'content-type': 'application/json' }); res.end(s); };
  const ui = (user && (user.userSearchResponse && user.userSearchResponse.user)) || user || {};
  const codes = (ui.roles || []).map(r => r.code);
  if (!codes.includes('ASSET_ADMINISTRATOR') && !codes.includes('SUPERUSER')) return send(403, { Errors: [{ code: 'AccessDenied', message: 'Only an Asset Administrator can use this.' }] });
  try { send(200, await handle(p, json, ui)); }
  catch (e) { send(e.code && e.code < 600 ? e.code : 500, { Errors: [{ code: 'LOCAL_ADMIN', message: e.message }] }); }
};
module.exports.changeOwnPassword = changeOwnPassword;
