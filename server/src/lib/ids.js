const prisma = require('./prisma');
// Human-friendly unique IDs, e.g. BJAS-MS-2026-0004
async function nextCode(prefix, model) {
  const year = new Date().getFullYear();
  const base = `${prefix}-${year}-`;
  const last = await prisma[model].findFirst({ where: { code: { startsWith: base } }, orderBy: { code: 'desc' }, select: { code: true } });
  const n = last ? Number(last.code.slice(base.length)) + 1 : 1;
  return base + String(n).padStart(4, '0');
}
module.exports = { nextCode };
