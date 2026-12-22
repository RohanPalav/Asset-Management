// LOCAL STAND-IN for the DIGIT zuul gateway (the upstream gateway needs extra infra: redis/rbac/etc.).
// What it does (mirrors the parts of zuul the Asset module relies on):
//   1. path-prefix routing to the local services (each service's context path == URL prefix)
//   2. authentication: validates access_token (RequestInfo.authToken / ?access_token) against egov-user /_details
//      and injects RequestInfo.userInfo into JSON bodies, like zuul's auth + pre filters
//   3. open (no-token) endpoint whitelist for login, localization, mdms
// What it does NOT do: rate limiting, tenant-wise RBAC (see RBAC flag below), multi-instance routing.
const http = require('http');
const localAdmin = require('./local-admin');
const localInbox = require('./local-inbox');
const PORT = +process.env.GW_PORT || 8100;
const RBAC = process.env.GW_RBAC === '1';   // ask egov-access-control to authorize each call
const H = 'localhost';
const routes = [
  ['/user', 8081], ['/access', 8091], ['/egov-mdms-service', 8094], ['/mdms-v2', 8288],
  ['/localization', 8087], ['/filestore', 8083], ['/egov-location', 8085],
  ['/egov-workflow-v2', 8280], ['/egov-idgen', 8088], ['/asset-services', 8098],
  ['/asset-calculator', 8077], ['/egov-hrms', 8099], ['/report', 8093], ['/inbox', 8097], ['/egov-enc-service', 1234],
];
const open = [/^\/user\/oauth\/token/, /^\/user\/citizen\/_create/, /^\/user\/password\/nologin/, /^\/user\/_logout/,
  /^\/localization\/messages/, /^\/egov-mdms-service\/v1\/_search/, /^\/egov-mdms-service\/v1\/_get/, /^\/egov-location\//,
  /^\/user-otp/, /^\/filestore\/v1\/files\/id/, /^\/filestore\/v1\/files\/url/, /^\/egov-mdms-service\/health/];
const cache = new Map();
function fwd(port, method, path, headers, body) {
  return new Promise((res, rej) => {
    const r = http.request({ host: H, port, method, path, headers }, (s) => {
      const c = []; s.on('data', d => c.push(d)); s.on('end', () => res({ status: s.statusCode, headers: s.headers, body: Buffer.concat(c) }));
    }); r.on('error', rej); if (body) r.write(body); r.end();
  });
}
async function userFor(token) {
  const hit = cache.get(token); if (hit && hit.exp > Date.now()) return hit.u;
  const r = await fwd(8081, 'POST', '/user/_details?access_token=' + encodeURIComponent(token), { 'content-type': 'application/json' }, '{}');
  if (r.status !== 200) return null;
  const u = JSON.parse(r.body.toString());
  if (((u.userSearchResponse && u.userSearchResponse.user) || u).active === false) return null;   // disabled accounts are rejected on every call (egov-user does not check 'active' at login)
  cache.set(token, { u, exp: Date.now() + 8000 }); return u;
}
function reply(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { 'content-type': 'application/json' }); res.end(b); }
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'); const p = url.pathname;
    const rt = routes.find(([pre]) => p === pre || p.startsWith(pre + '/') || p.startsWith(pre + '?'));
    if (p === '/health') return reply(res, 200, { status: 'UP', note: 'local gateway stand-in' });
    if (p.startsWith('/local-admin/')) {   // local admin console API (see local-admin.js); needs a valid token, checks the Asset Administrator role itself
      const ch = []; for await (const c of req) ch.push(c); const raw = Buffer.concat(ch).toString();
      let j = null; try { j = raw ? JSON.parse(raw) : {}; } catch { return reply(res, 400, { Errors: [{ code: 'BAD_JSON', message: 'bad json' }] }); }
      const tk = url.searchParams.get('access_token') || req.headers['auth-token'] || (j.RequestInfo && j.RequestInfo.authToken);
      const usr = tk ? await userFor(tk) : null;
      if (!usr) return reply(res, 401, { Errors: [{ code: 'InvalidAccessTokenException', message: 'Invalid access token' }] });
      return localAdmin(req, res, p, j, usr);
    }
    if (!rt) return reply(res, 404, { Errors: [{ code: 'NO_ROUTE', message: 'gateway stand-in has no route for ' + p }] });
    const chunks = []; for await (const c of req) chunks.push(c); let body = Buffer.concat(chunks);
    const ct = (req.headers['content-type'] || '');
    const isJson = ct.includes('json') && body.length;
    let json = isJson ? JSON.parse(body.toString()) : null;
    const isOpen = open.some(r => r.test(p));
    let token = url.searchParams.get('access_token') || req.headers['auth-token'] || json?.RequestInfo?.authToken || json?.requestInfo?.authToken;
    let user = null;
    if (!isOpen) {
      if (!token) return reply(res, 401, { Errors: [{ code: 'UnauthorizedAccessException', message: 'Not authenticated' }] });
      user = await userFor(token);
      if (!user) return reply(res, 401, { Errors: [{ code: 'InvalidAccessTokenException', message: 'Invalid access token' }] });
      if (RBAC) {
        const ui0 = user.userSearchResponse?.user || user;
        const a = await fwd(8091, 'POST', '/access/v1/actions/_authorize', { 'content-type': 'application/json' },
          JSON.stringify({ RequestInfo: { apiId: 'gw', ts: Date.now(), msgId: 'gw' }, AuthorizationRequest: { roles: (ui0.roles || []).map(r => ({ code: r.code, name: r.name, tenantId: r.tenantId })), uri: p, tenantIds: [url.searchParams.get('tenantId') || json?.Asset?.tenantId || json?.RequestInfo?.userInfo?.tenantId || ui0.tenantId || 'pg'] } }));
        if (a.status !== 200) return reply(res, 403, { Errors: [{ code: 'AccessDenied', message: 'not authorized for ' + p }] });
      }
    }
    if (p === '/user/password/_update' && json && user) return localAdmin.changeOwnPassword(res, json, user);
    if (json && user) {
      const ui = user.userSearchResponse?.user || user; // egov-user returns the user fields at top level
      const key = json.RequestInfo ? 'RequestInfo' : json.requestInfo ? 'requestInfo' : null;
      if (key) { json[key].userInfo = { id: ui.id, uuid: ui.uuid, userName: ui.userName, name: ui.name, mobileNumber: ui.mobileNumber, emailId: ui.emailId, type: ui.type, roles: ui.roles, tenantId: ui.tenantId }; }
      body = Buffer.from(JSON.stringify(json));
    }
    // asset search returns a placeholder document made of nulls for assets without documents; sending it back on update makes the
    // persister fail (documentid is NOT NULL) and the whole update, including the new status, is rolled back. Drop empty placeholders.
    if (json && json.Asset && /^\/asset-services\/v1\/assets\/(_create|_update)/.test(p)) {
      // the stock Edit page pre-fills the department as COMMON_MASTERS_DEPARTMENT_<code> and saves that text when the user leaves it untouched
      if (typeof json.Asset.department === 'string') json.Asset.department = json.Asset.department.replace(/^(COMMON_MASTERS_DEPARTMENT_)+/, '');
      if (Array.isArray(json.Asset.documents)) json.Asset.documents = json.Asset.documents.filter(d => d && (d.documentId || d.documentType || d.fileStoreId || d.documentUid));
      body = Buffer.from(JSON.stringify(json));
    }
    let inboxKeep = null, inboxJson = null;
    if (p === '/inbox/v1/_search' && json && user && localInbox.isAssetInbox(json)) { inboxJson = json; inboxKeep = localInbox.prepare(json); body = Buffer.from(JSON.stringify(json)); }
    const h = { ...req.headers, host: H + ':' + rt[1] }; delete h.connection; if (body.length) h['content-length'] = body.length; else delete h['content-length'];
    const r = await fwd(rt[1], req.method, req.url, h, body.length ? body : null);
    if (inboxKeep && r.status === 200) {
      try { const up = JSON.parse(r.body.toString()); const ui = user.userSearchResponse?.user || user;
        const merged = await localInbox.merge(inboxJson, up, inboxKeep, { id: ui.id, uuid: ui.uuid, userName: ui.userName, type: ui.type, roles: ui.roles, tenantId: ui.tenantId });
        return reply(res, 200, merged); } catch (e) { console.error('inbox merge failed', e.message); }
    }
    if (r.status === 200 && /^\/user\/oauth\/token/.test(req.url)) {   // egov-user does not check 'active' at login: refuse disabled accounts here
      try { const o = JSON.parse(r.body.toString()); if (o.UserRequest && o.UserRequest.active === false) return reply(res, 400, { error: 'invalid_request', error_description: 'This account has been disabled. Contact your Asset Administrator.' }); } catch (e) { }
    }
    const oh = { ...r.headers }; delete oh['transfer-encoding'];
    res.writeHead(r.status, oh); res.end(r.body);
  } catch (e) { reply(res, 502, { Errors: [{ code: 'GATEWAY_ERROR', message: String(e.message || e) }] }); }
}).listen(PORT, '127.0.0.1', () => console.log('gateway stand-in on ' + PORT + ' rbac=' + RBAC));

