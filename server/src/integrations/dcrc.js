// DCRC – fetch personal information by CID (Data Requirement #1)
const config = require('../lib/config');
const mock = require('./mockData');

async function fetchCitizen(cid) {
  if (!/^\d{11}$/.test(String(cid))) return null;
  if (config.dcrcMode === 'mock') return mock.citizens[cid] || null;
  const res = await fetch(`${config.dcrcUrl}/citizens/${encodeURIComponent(cid)}`, { headers: { Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`DCRC API error ${res.status}`);
  const d = await res.json();
  return { cid: d.cid, name: d.fullName || d.name, country: d.country || 'Bhutan' };
}
module.exports = { fetchCitizen };
