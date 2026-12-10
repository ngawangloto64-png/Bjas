// Bhutan NDI – login & verified identity attributes (Data Requirement #2).
// Live mode: create a proof request at the NDI verifier, the user scans the QR with the
// Bhutan NDI wallet, and we poll/receive the verified presentation (CID + name).
// Mock mode: a proof request is "fulfilled" by POSTing a CID to /auth/ndi/mock-fulfil.
const crypto = require('crypto');
const config = require('../lib/config');
const { fetchCitizen } = require('./dcrc');

const pending = new Map(); // threadId -> { status, attributes, createdAt }

async function createProofRequest() {
  const threadId = crypto.randomUUID();
  if (config.ndiMode === 'live') {
    const res = await fetch(`${config.ndiVerifierUrl}/proof-request`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proofName: 'BJAS Login', attributes: [{ name: 'ID Number' }, { name: 'Full Name' }] }),
    });
    const d = await res.json();
    pending.set(d.threadId, { status: 'PENDING', createdAt: Date.now() });
    return { threadId: d.threadId, deepLink: d.deepLinkURL, qr: d.proofRequestURL };
  }
  pending.set(threadId, { status: 'PENDING', createdAt: Date.now() });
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

// Called by the live NDI webhook
function receivePresentation(threadId, attributes) {
  pending.set(threadId, { status: 'VERIFIED', attributes, createdAt: Date.now() });
}

function getStatus(threadId) {
  const p = pending.get(threadId);
  if (!p) return null;
  if (Date.now() - p.createdAt > 5 * 60_000) { pending.delete(threadId); return { status: 'EXPIRED' }; }
  return p;
}
function consume(threadId) { const p = pending.get(threadId); pending.delete(threadId); return p; }

module.exports = { createProofRequest, mockFulfil, receivePresentation, getStatus, consume };
