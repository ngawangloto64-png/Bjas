// ZESt (RCSC) – fetch employee details for civil servants (Data Requirement #3)
const config = require('../lib/config');
const mock = require('./mockData');

async function fetchEmployee(cid) {
  if (config.zestMode === 'mock') return mock.employees[cid] || null;
  const res = await fetch(`${config.zestUrl}/employees/by-cid/${encodeURIComponent(cid)}`, { headers: { Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`ZESt API error ${res.status}`);
  const d = await res.json();
  return { eid: d.eid, name: d.name, agency: d.agency, division: d.division, designation: d.designation, academicQualification: d.academicQualification };
}
module.exports = { fetchEmployee };
