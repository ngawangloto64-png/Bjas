// Research Proposal workflow (LRTC / LRAC): adapter, guards & effects
const prisma = require('../lib/prisma');
const { registerAdapter, registerGuard, registerEffect } = require('./engine');
const { usersWithRole } = require('../lib/notify');
const { bad } = require('../lib/errors');

const load = (id) => prisma.proposal.findUnique({ where: { id }, include: { committee: true, files: true } });

function committeeUsers(p, committee, role) {
  return p.committee.filter((c) => c.committee === committee && (role === 'ALL' || c.role === role)).map((c) => c.userId);
}

registerAdapter('PROPOSAL', {
  model: 'proposal',
  workflowCode: 'PROPOSAL',
  load,
  async tokens(p, user) {
    const t = [];
    if (p.submitterId === user.id) t.push('owner');
    for (const c of p.committee.filter((x) => x.userId === user.id)) t.push(`committee:${c.committee}:${c.role}`, `committee:${c.committee}:ALL`);
    return t;
  },
  async resolveAssignee(p, role) {
    if (role === 'owner') return p.submitterId;
    const m = /^committee:(\w+):(\w+)$/.exec(role || '');
    if (m) return committeeUsers(p, m[1], m[2])[0] ?? null;
    return null;
  },
  async resolveTargets(p, target) {
    if (target === 'owner') return [p.submitterId];
    if (target.startsWith('role:')) return (await usersWithRole(target.slice(5))).map((u) => u.id);
    const m = /^committee:(\w+):(\w+)$/.exec(target);
    if (m) return committeeUsers(p, m[1], m[2]);
    return [];
  },
  async isOwnerUser(p, userId) { return p.submitterId === userId; },
  reference: (p) => `Research proposal ${p.code} "${p.title}"`,
  link: (p) => `/app/proposals/${p.id}`,
});

// ── guards ───────────────────────────────────────────────────────────────────
registerGuard('PR_COMPLETE', async ({ entity: p }) => {
  const errs = [];
  if (!p.title) errs.push('research title');
  if (!['INTERNAL', 'EXTERNAL'].includes(p.type)) errs.push('proposal type');
  if (!p.periodFrom || !p.periodTo) errs.push('research period');
  else if (p.periodTo <= p.periodFrom) errs.push('research period "To" must be later than "From"');
  if (!p.thematicAreaIds?.length) errs.push('thematic area');
  const r = p.researcher || {};
  if (!r.name || !r.email || !r.contactNumber) errs.push('researcher details');
  const effort = Number(r.timeEffort);
  if (!(effort > 0 && effort <= 100)) errs.push('researcher time allocation (1-100%)');
  for (const c of p.coResearchers || []) {
    if (!c.name || !c.email || !c.contactNumber || !(Number(c.timeAllocation) > 0 && Number(c.timeAllocation) <= 100)) { errs.push('co-researcher details'); break; }
  }
  for (const f of p.funding || []) if (Number(f.amount) < 0) { errs.push('funding amount cannot be negative'); break; }
  const kinds = new Set(p.files.map((f) => f.kind));
  if (!kinds.has('PROPOSAL')) errs.push('proposal document');
  if (p.ethicalClearance) {
    if (!p.ethicsTypes.length) errs.push('ethical clearance type');
    if (p.ethicsTypes.includes('ANIMAL')) {
      const f3 = p.form3 || {};
      if (!f3.speciesInvolvement?.length || !f3.locations?.length || !f3.significance || !f3.species?.length || !f3.declaration) errs.push('LRED Form 3 (animal ethics)');
      if (f3.speciesInvolvement?.some((s) => ['IMPORTED', 'PROTECTED'].includes(s)) && !kinds.has('AUTHORITY_APPROVAL')) errs.push('approval from relevant authorities (protected/imported species)');
      if (f3.previousResearch === true && !f3.previousResearchDetails) errs.push('details of previous research');
    }
    if (p.ethicsTypes.includes('HUMAN') && !kinds.has('HUMAN_CLEARANCE')) errs.push('human research ethical clearance');
  }
  if (p.materialTransfer && !kinds.has('MTA')) errs.push('signed Material Transfer Agreement');
  if (p.aiUsed && (!(p.aiPercent > 0 && p.aiPercent <= 100) || !p.aiCategoryId || !p.aiDeclaration)) errs.push('AI usage declaration (category, percentage, declaration)');
  if (errs.length) throw bad(`Proposal incomplete: ${errs.join('; ')}`);
});

function committeeGuard(committee) {
  return async ({ data, entity }) => {
    const members = data.members || [];
    const roles = members.map((m) => m.role);
    if (!roles.includes('CHAIR')) throw bad(`Assign a ${committee} Chairperson`);
    if (!roles.includes('MS')) throw bad(`Assign a ${committee} Member Secretary`);
    if (roles.filter((r) => r === 'CHAIR').length > 1) throw bad('Only one Chairperson can be assigned');
    if (members.some((m) => Number(m.userId) === entity.submitterId)) throw bad('The researcher cannot be a committee member on their own proposal');
  };
}
registerGuard('PR_LRTC_COMMITTEE_VALID', committeeGuard('LRTC'));
registerGuard('PR_LRAC_COMMITTEE_VALID', committeeGuard('LRAC'));
registerGuard('PR_IS_INTERNAL', async ({ entity }) => { if (entity.type !== 'INTERNAL') throw bad('Applicable to internal proposals only'); }, { visibility: true });
registerGuard('PR_IS_EXTERNAL', async ({ entity }) => { if (entity.type !== 'EXTERNAL') throw bad('Applicable to external proposals only'); }, { visibility: true });
registerGuard('PR_RETURN_LRTC', async ({ entity }) => { if (entity.revisionReturnState === 'LRAC_REVIEW') throw bad('Not applicable'); }, { visibility: true });
registerGuard('PR_RETURN_LRAC', async ({ entity }) => { if (entity.revisionReturnState !== 'LRAC_REVIEW') throw bad('Not applicable'); }, { visibility: true });

// ── effects ──────────────────────────────────────────────────────────────────
async function snapshot(p, userId) {
  const fresh = await load(p.id);
  const { committee, ...rest } = fresh;
  await prisma.proposalVersion.upsert({
    where: { proposalId_version: { proposalId: p.id, version: fresh.version } },
    update: { snapshot: JSON.parse(JSON.stringify(rest)), uploadedById: userId },
    create: { proposalId: p.id, version: fresh.version, snapshot: JSON.parse(JSON.stringify(rest)), uploadedById: userId },
  });
}

registerEffect('PR_ON_SUBMIT', async ({ entity, user }) => {
  await prisma.proposal.update({ where: { id: entity.id }, data: { submittedAt: entity.submittedAt || new Date() } });
  await snapshot(entity, user?.id);
});

registerEffect('PR_NEW_VERSION', async (ctx) => {
  // resubmission against the same Proposal ID as a new version (BR Researcher #5, #6)
  ctx.entityPatch = { version: ctx.entity.version + 1 };
}, { phase: 'pre' });
registerEffect('PR_SNAPSHOT', async ({ entity, user }) => snapshot(entity, user?.id));

function assignCommittee(committee) {
  return async ({ entity, data }) => {
    await prisma.committeeMember.deleteMany({ where: { entityType: 'PROPOSAL', entityId: entity.id, committee } });
    for (const m of data.members) {
      await prisma.committeeMember.create({ data: { entityType: 'PROPOSAL', entityId: entity.id, proposalRef: entity.id, committee, role: m.role, userId: Number(m.userId) } });
    }
  };
}
registerEffect('PR_ASSIGN_LRTC', assignCommittee('LRTC'), { phase: 'pre' });
registerEffect('PR_ASSIGN_LRAC', assignCommittee('LRAC'), { phase: 'pre' });

registerEffect('PR_SET_RECOMMENDATION', async (ctx) => {
  ctx.entityPatch = { ...(ctx.entityPatch || {}), recommendation: ctx.transition.action };
  ctx.historyData = { recommendation: ctx.transition.action, committeeNotes: ctx.data.committeeNotes };
}, { phase: 'pre' });

registerEffect('PR_RETURN_FROM_LRTC', async (ctx) => { ctx.entityPatch = { revisionReturnState: 'LRTC_REVIEW', recommendation: 'REVISION' }; }, { phase: 'pre' });
registerEffect('PR_RETURN_FROM_LRAC', async (ctx) => { ctx.entityPatch = { revisionReturnState: 'LRAC_REVIEW', recommendation: 'REVISION' }; }, { phase: 'pre' });

registerEffect('PR_GENERATE_ENDORSEMENT', async ({ entity, user }) => {
  // template fields are read from the master table and frozen into the proposal so
  // later template changes never alter issued letters (BR Approval #3)
  const tpl = await prisma.endorsementTemplate.findFirst({ where: { isActive: true }, orderBy: { version: 'desc' } });
  const researcher = entity.researcher || {};
  await prisma.proposal.update({
    where: { id: entity.id },
    data: {
      endorsedAt: new Date(),
      endorsementLetter: {
        templateVersion: tpl?.version, template: tpl ? JSON.parse(JSON.stringify(tpl)) : null,
        proposalCode: entity.code, title: entity.title, type: entity.type, researcher: researcher.name, agency: researcher.agency,
        periodFrom: entity.periodFrom, periodTo: entity.periodTo, totalFunding: entity.totalFunding,
        endorsedBy: user?.name, endorsedAt: new Date(),
      },
    },
  });
});

module.exports = { load };
