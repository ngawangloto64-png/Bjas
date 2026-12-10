// Abstract (symposium) workflow: adapter, guards & effects
const prisma = require('../lib/prisma');
const { registerAdapter, registerGuard, registerEffect } = require('./engine');
const { usersWithRole } = require('../lib/notify');
const { bad } = require('../lib/errors');

const load = (id) => prisma.abstract.findUnique({ where: { id }, include: { committee: true, event: true } });
const committeeUsers = (a, role) => a.committee.filter((c) => role === 'ALL' || c.role === role).map((c) => c.userId);

registerAdapter('ABSTRACT', {
  model: 'abstract',
  workflowCode: 'ABSTRACT',
  load,
  async tokens(a, user) {
    const t = [];
    if (a.submitterId === user.id) t.push('owner');
    for (const c of a.committee.filter((x) => x.userId === user.id)) t.push(`committee:ABSTRACT:${c.role}`, 'committee:ABSTRACT:ALL');
    return t;
  },
  async resolveAssignee(a, role) {
    if (role === 'owner') return a.submitterId;
    const m = /^committee:ABSTRACT:(\w+)$/.exec(role || '');
    if (m) return committeeUsers(a, m[1])[0] ?? null;
    return null;
  },
  async resolveTargets(a, target) {
    if (target === 'owner') return [a.submitterId];
    if (target.startsWith('role:')) return (await usersWithRole(target.slice(5))).map((u) => u.id);
    const m = /^committee:ABSTRACT:(\w+)$/.exec(target);
    if (m) return committeeUsers(a, m[1]);
    return [];
  },
  async dueOverride(a, state) {
    if (state === 'SUBMITTED') return a.event.screeningDeadline;
    if (state === 'COMMITTEE_REVIEW') return a.event.reviewDeadline;
    return null;
  },
  async isOwnerUser(a, userId) { return a.submitterId === userId; },
  reference: (a) => `Abstract ${a.code} "${a.title}"`,
  link: (a) => `/app/abstracts/${a.id}`,
});

registerGuard('AB_WINDOW_OPEN', async ({ entity }) => {
  const now = new Date();
  const ev = entity.event;
  if (!ev.isPublished) throw bad('The call for abstracts is not open');
  if (now < ev.openDate) throw bad('The submission window has not opened yet');
  if (now > ev.closeDate) throw bad('The submission window for this call has closed');
});

registerGuard('AB_COMPLETE', async ({ entity: a }) => {
  const errs = [];
  if (!a.title) errs.push('title');
  if (!a.categoryIds?.length) errs.push('category');
  if (!a.yearOfPublication) errs.push('year');
  const info = a.authorInfo || {};
  if (!info.name || !info.email || !info.contactNumber || !info.designation || !info.agency) errs.push('author details');
  const minYear = new Date().getFullYear() - (a.event.validityYears ?? 3);
  if (a.yearOfPublication && a.yearOfPublication < minYear) errs.push(`research completed before ${minYear} is not eligible`);
  if (!a.body && !a.filePath) errs.push('abstract text or file');
  if (errs.length) throw bad(`Abstract incomplete: ${errs.join(', ')}`);
});

registerGuard('AB_COMMITTEE_VALID', async ({ data, entity }) => {
  const members = data.members || [];
  if (!members.some((m) => m.role === 'CHAIR')) throw bad('Assign a Chairperson');
  if (members.filter((m) => m.role === 'CHAIR').length > 1) throw bad('Only one Chairperson can be assigned');
  if (members.some((m) => Number(m.userId) === entity.submitterId)) throw bad('The author cannot sit on the committee for their own abstract');
});

registerEffect('AB_ON_SUBMIT', async ({ entity }) => {
  await prisma.abstract.update({ where: { id: entity.id }, data: { submittedAt: new Date() } });
});

registerEffect('AB_ASSIGN_COMMITTEE', async ({ entity, data }) => {
  await prisma.committeeMember.deleteMany({ where: { entityType: 'ABSTRACT', entityId: entity.id } });
  for (const m of data.members) {
    await prisma.committeeMember.create({ data: { entityType: 'ABSTRACT', entityId: entity.id, abstractRef: entity.id, committee: 'ABSTRACT', role: m.role, userId: Number(m.userId) } });
  }
  if (data.categoryIds?.length) await prisma.abstract.update({ where: { id: entity.id }, data: { categoryIds: data.categoryIds.map(Number) } });
}, { phase: 'pre' });

registerEffect('AB_SET_RECOMMENDATION', async (ctx) => {
  ctx.entityPatch = { recommendation: ctx.transition.action };
}, { phase: 'pre' });

module.exports = { load };
