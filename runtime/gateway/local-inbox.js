// LOCAL ADDITION (not UPYOG): the asset inbox also lists APPROVED applications, newest first.
// The stock inbox only returns applications that still wait for the caller's action, so an approved
// application (terminal state) would disappear. This wraps /inbox/v1/_search for the asset-create service only.
const http = require('http');
function call(port, path, obj) {
  return new Promise((res, rej) => {
    const b = Buffer.from(JSON.stringify(obj));
    const r = http.request({ host: '127.0.0.1', port, method: 'POST', path, headers: { 'content-type': 'application/json', 'content-length': b.length } }, s => {
      const c = []; s.on('data', d => c.push(d)); s.on('end', () => { try { res(JSON.parse(Buffer.concat(c).toString())); } catch (e) { res({}); } });
    }); r.on('error', rej); r.end(b);
  });
}
const isAssetInbox = j => !!(j && j.inbox && j.inbox.processSearchCriteria && (j.inbox.processSearchCriteria.businessService || []).includes('asset-create'));
const tOf = it => (it.ProcessInstance && it.ProcessInstance.auditDetails && (it.ProcessInstance.auditDetails.createdTime || it.ProcessInstance.auditDetails.lastModifiedTime)) || 0;

// before forwarding: remember paging and ask the inbox service for everything (the list is small), we page after merging
function prepare(json) {
  const ib = json.inbox; const keep = { limit: Number(ib.limit) || 10, offset: Number(ib.offset) || 0 };
  ib.limit = 500; ib.offset = 0; return keep;
}
// after the inbox answered: add APPROVED applications, sort newest first, apply the original paging
async function merge(json, upstream, keep, userInfo) {
  const ib = json.inbox; const pc = ib.processSearchCriteria || {}; const msc = ib.moduleSearchCriteria || {};
  const wanted = (pc.status || []);
  let items = (upstream.items || []).slice(); let statusMap = (upstream.statusMap || []).slice();
  if (!wanted.length || wanted.includes('APPROVED')) {
    const q = new URLSearchParams({ tenantId: ib.tenantId || pc.tenantId, status: 'APPROVED', limit: '500', offset: '0' });
    for (const k of ['applicationNo', 'assetClassification', 'assetParentCategory']) if (msc[k]) q.set(k, Array.isArray(msc[k]) ? msc[k][0] : msc[k]);
    const r = await call(8098, '/asset-services/v1/assets/_search?' + q.toString(), { RequestInfo: { apiId: 'gw', ts: Date.now(), msgId: 'gw', userInfo } });
    const have = new Set(items.map(i => i.businessObject && i.businessObject.applicationNo));
    const approved = (r.Assets || []).filter(a => !have.has(a.applicationNo));
    for (const a of approved) {
      const ad = a.auditDetails || {}; const ts = ad.lastModifiedTime || ad.createdTime || a.applicationDate || 0;
      items.push({ ProcessInstance: { tenantId: a.tenantId, businessService: 'asset-create', businessId: a.applicationNo, action: 'APPROVE', moduleName: 'asset-services',
        state: { state: 'APPROVED', applicationStatus: 'APPROVED', isTerminateState: true, actions: [] }, nextActions: [], auditDetails: { createdTime: ts, lastModifiedTime: ts } },
        businessObject: a, serviceObject: null });
    }
    if (approved.length) statusMap.push({ count: approved.length, applicationstatus: 'APPROVED', businessservice: 'asset-create' });
  }
  items.sort((x, y) => tOf(y) - tOf(x));
  const total = items.length;
  return { ...upstream, totalCount: total, statusMap, items: items.slice(keep.offset, keep.offset + keep.limit) };
}
module.exports = { isAssetInbox, prepare, merge };
