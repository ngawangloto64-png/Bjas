// Bhutan NDI – login & verified identity attributes (Data Requirement #2).
//
// live mode (NDI_MODE=live), per the NDI verifier OpenAPI spec (staging: demo-client.bhutanndi.com):
//   1. POST {NDI_AUTH_URL}                      client_credentials → access_token (cached until expiry)
//   2. POST {NDI_VERIFIER_URL}/verifier/v1/proof-request
//        { proofName, proofAttributes:[{name, restrictions:[{schema_name}]}], purpose, expiresInSeconds }
//        → { proofRequestThreadId, proofRequestURL (QR), deepLinkURL (wallet) }
//   3. GET  {NDI_VERIFIER_URL}/verifier/v1/proof-request/{threadId}/presentation
//        409 = still processing · 200 = present-proof/presentation-result | present-proof/rejected
//      Polling avoids needing a public webhook URL or a NATS seed, so it also works on localhost.
// mock mode: a proof request is "fulfilled" by POSTing a CID to /auth/ndi/mock-fulfil (development only).
const crypto = require('crypto');
const config = require('../lib/config');
const { fetchCitizen } = require('./dcrc');

const pending = new Map(); // threadId -> { status, attributes, createdAt, ttlMs, live }
const ATTR_CID = 'ID Number';
const ATTR_NAME = 'Full Name';

// ── live: token ─────────────────────────────────────────────────────────────
let tokenCache = { token: null, exp: 0 };
async function accessToken() {
  if (tokenCache.token && Date.now() < tokenCache.exp - 60_000) return tokenCache.token;
  if (!config.ndiClientId || !config.ndiClientSecret) throw new Error('NDI client credentials are not configured');
  const res = await fetch(config.ndiAuthUrl, {
    method: 'POST', headers: { accept: '*/*', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: config.ndiClientId, client_secret: config.ndiClientSecret, grant_type: config.ndiGrantType }),
  });
  if (!res.ok) throw new Error(`NDI authentication failed (${res.status})`);
  const d = await res.json();
  tokenCache = { token: d.access_token, exp: Date.now() + (Number(d.expires_in) || 3600) * 1000 };
  return tokenCache.token;
}

async function verifier(path, init = {}) {
  const token = await accessToken();
  return fetch(`${config.ndiVerifierUrl.replace(/\/$/, '')}${path}`, {
    ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
}

// Revealed attributes may arrive as revealed_attrs / revealed_attr_groups, keyed by attribute name
// or by a referent, with values as [{ value }], { raw, encoded }, { values: {...} } or plain strings.
// Collect every (name → value) pair we can find, matching names loosely ("ID Number" = "id_number").
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function collectAttrs(obj, out = {}, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 8) return out;
  for (const key of ['revealed_attrs', 'revealed_attr_groups', 'self_attested_attrs']) {
    const group = obj[key];
    if (group && typeof group === 'object') {
      for (const [k, v] of Object.entries(group)) {
        const first = Array.isArray(v) ? v[0] : v;
        if (first && typeof first === 'object' && first.values && typeof first.values === 'object') {
          for (const [gk, gv] of Object.entries(first.values)) out[norm(gk)] ??= scalar(gv);
        } else {
          out[norm(first?.name || k)] ??= scalar(first);
        }
      }
    }
  }
  for (const v of Object.values(obj)) if (v && typeof v === 'object') collectAttrs(v, out, depth + 1);
  return out;
}
function scalar(v) {
  if (v == null) return null;
  if (typeof v !== 'object') return String(v).trim() || null;
  return scalar(v.value ?? v.raw ?? null);
}
// masked structure for logs – never log personal values
const maskShape = (o, d = 0) => {
  if (Array.isArray(o)) return o.slice(0, 2).map((x) => maskShape(x, d + 1));
  if (o && typeof o === 'object' && d < 8) return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, maskShape(v, d + 1)]));
  return typeof o === 'string' ? (o.length > 3 ? `<${o.length} chars>` : '<short>') : o;
};

// ── public API (used by routes/auth.js) ──────────────────────────────────────
async function createProofRequest({ purpose = 'login' } = {}) {
  if (config.ndiMode === 'live') {
    const ttl = config.ndiProofTtlSeconds;
    const res = await verifier('/verifier/v1/proof-request', {
      method: 'POST',
      body: JSON.stringify({
        proofName: purpose === 'ekyc' ? 'BJAS Registration' : 'BJAS Login',
        proofAttributes: [ATTR_CID, ATTR_NAME].map((name) => ({ name, restrictions: [{ schema_name: config.ndiSchemaId }] })),
        purpose: ['login', 'ekyc'].includes(purpose) ? purpose : 'login',
        expiresInSeconds: ttl,
      }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.data?.proofRequestThreadId) throw new Error(`NDI proof request failed (${res.status})`);
    const { proofRequestThreadId: threadId, proofRequestURL, deepLinkURL } = body.data;
    pending.set(threadId, { status: 'PENDING', createdAt: Date.now(), ttlMs: ttl * 1000, live: true });
    return { threadId, deepLink: deepLinkURL, qr: proofRequestURL };
  }
  const threadId = crypto.randomUUID();
  pending.set(threadId, { status: 'PENDING', createdAt: Date.now(), ttlMs: 5 * 60_000 });
  return { threadId, deepLink: `bhutanndi://mock/${threadId}`, qr: `mock-ndi:${threadId}`, mock: true };
}

async function mockFulfil(threadId, cid) {
  const p = pending.get(threadId);
  if (!p) return null;
  const citizen = await fetchCitizen(cid);
  if (!citizen) { p.status = 'REJECTED'; return p; }
  p.status = 'VERIFIED';
  p.attributes = { cid: citizen.cid, name: citizen.name };
  return p;
}

// Called by a registered NDI webhook (optional – polling already covers live mode)
function receivePresentation(threadId, attributes) {
  pending.set(threadId, { status: 'VERIFIED', attributes, createdAt: Date.now(), ttlMs: 5 * 60_000 });
}

async function pollLive(threadId, p) {
  let res;
  try { res = await verifier(`/verifier/v1/proof-request/${encodeURIComponent(threadId)}/presentation`); } catch { return; }
  const tag = `[ndi] thread …${String(threadId).slice(-6)}`;
  if (res.status === 404 || res.status === 503) return; // not shared yet / temporarily unavailable
  if (res.status === 409) {
    // 409 = processing (retry) | blocked | not verified (per the verifier OpenAPI spec)
    const st = String((await res.json().catch(() => null))?.data?.status || 'processing').toLowerCase();
    if (st === 'processing') return;
    return reject(p, tag, /block/.test(st) ? 'BLOCKED' : 'NOT_VERIFIED', `409 status=${st}`);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) { console.warn(`${tag} presentation HTTP ${res.status}`); return; }
  console.log(`${tag} presentation received: ${JSON.stringify(maskShape(body)).slice(0, 3000)}`);
  const payload = body.data ?? body;
  const type = String(payload.type || payload.data?.type || '');
  const result = payload.verification_result ?? payload.data?.verification_result;
  if (/rejected|declin|abandon/i.test(type)) return reject(p, tag, 'DECLINED', `type=${type}`);
  // NDI staging reports success as "ProofValidated"; accept the known success values only
  if (result && !/^(proofvalidated|verified|valid|true)$/i.test(String(result))) return reject(p, tag, 'NOT_VERIFIED', `verification_result=${result}`);
  const attrs = collectAttrs(payload);
  const cid = attrs[norm(ATTR_CID)] || attrs.cid || attrs.idnumber;
  const name = attrs[norm(ATTR_NAME)] || attrs.fullname || attrs.name;
  if (!cid) return reject(p, tag, 'MISSING_CID', `attribute keys found: ${Object.keys(attrs).join(',') || 'none'}`);
  console.log(`${tag} verified (attributes: ${Object.keys(attrs).join(',')})`);
  p.status = 'VERIFIED';
  p.attributes = { cid, name };
}

function reject(p, tag, reason, detail) {
  console.warn(`${tag} rejected: ${reason} (${detail})`);
  p.status = 'REJECTED';
  p.reason = reason;
}

async function getStatus(threadId) {
  const p = pending.get(threadId);
  if (!p) return null;
  if (Date.now() - p.createdAt > p.ttlMs + 30_000 && p.status === 'PENDING') { pending.delete(threadId); return { status: 'EXPIRED' }; }
  if (p.live && p.status === 'PENDING') await pollLive(threadId, p);
  return p;
}
function consume(threadId) { const p = pending.get(threadId); pending.delete(threadId); return p; }

module.exports = { createProofRequest, mockFulfil, receivePresentation, getStatus, consume, _test: { collectAttrs, norm } };
