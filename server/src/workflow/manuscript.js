// Manuscript (Journal) workflow: adapter, guards & effects
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../lib/prisma');
const { registerAdapter, registerGuard, registerEffect } = require('./engine');
const { addWorkingDays } = require('../lib/workingDays');
const { notifyUser, usersWithRole } = require('../lib/notify');
const { bad } = require('../lib/errors');

const EDITORIAL = ['EIC', 'EDITORIAL_BOARD'];

async function load(id) {
  return prisma.manuscript.findUnique({ where: { id }, include: { contributors: true, reviews: true } });
}

async function isAuthor(ms, user) {
  if (!user) return false;
  if (ms.submitterId === user.id) return true;
  const email = (user.email || '').toLowerCase();
  if (String(ms.authorInfo?.email || '').toLowerCase() === email) return true;
  return ms.contributors.some((c) => c.userId === user.id || c.email.toLowerCase() === email || (user.cid && c.cid === user.cid));
}

async function editorsFor(ms) {
  if (ms.handlingEditorId) return [ms.handlingEditorId];
  const eics = await usersWithRole('EIC');
  const out = [];
  for (const u of eics) {
    const full = await prisma.user.findUnique({ where: { id: u.id } });
    if (!(await isAuthor(ms, full))) out.push(u.id);
  }
  return out;
}

registerAdapter('MANUSCRIPT', {
  model: 'manuscript',
  workflowCode: 'MANUSCRIPT',
  load,
  isAuthor,
  conflictTokens: ['EIC', 'EDITORIAL_BOARD', 'handler', 'REVIEWER', 'assignee', 'COPY_EDITOR', 'copyeditor', 'PUBLISHER', 'publisher'],
  async tokens(ms, user, activeRole) {
    const t = [];
    if (ms.submitterId === user.id || (await isAuthor(ms, user))) t.push('owner');
    if (ms.handlingEditorId === user.id && EDITORIAL.includes(activeRole)) t.push('handler');
    if (activeRole === 'COPY_EDITOR' && ms.copyEditorIds.includes(user.id)) t.push('copyeditor');
    if (activeRole === 'PUBLISHER' && ms.publisherIds.includes(user.id)) t.push('publisher');
    if (activeRole === 'REVIEWER' && ms.reviews.some((r) => r.reviewerId === user.id && r.round === ms.round && r.status !== 'CANCELLED')) t.push('assignee');
    return t;
  },
  async resolveAssignee(ms, role) {
    if (role === 'handler' || role === 'EIC') return ms.handlingEditorId;
    if (role === 'owner') return ms.submitterId;
    if (role === 'COPY_EDITOR') return ms.copyEditorIds[0] ?? null;
    if (role === 'PUBLISHER') return ms.publisherIds[0] ?? null;
    return null;
  },
  async resolveTargets(ms, target) {
    if (target === 'owner') return [ms.submitterId];
    if (target === 'editors' || target === 'handler') return editorsFor(ms);
    if (target === 'reviewers') return ms.reviews.filter((r) => r.round === ms.round && r.status !== 'CANCELLED').map((r) => r.reviewerId);
    if (target === 'copyeditors') return ms.copyEditorIds;
    if (target === 'publishers') return ms.publisherIds;
    if (target.startsWith('role:')) {
      const users = await usersWithRole(target.slice(5));
      const out = [];
      for (const u of users) { const full = await prisma.user.findUnique({ where: { id: u.id } }); if (!(await isAuthor(ms, full))) out.push(u.id); }
      return out;
    }
    return [];
  },
  async isOwnerUser(ms, userId) { return ms.submitterId === userId; },
  async guestEmail(ms) { return ms.submitterId ? null : ms.authorInfo?.email; },
  reference: (ms) => `Manuscript ${ms.code} "${ms.title}"`,
  link: (ms) => `/app/manuscripts/${ms.id}`,
});

// ── guards ───────────────────────────────────────────────────────────────────
registerGuard('MS_SUBMISSION_COMPLETE', async ({ entity }) => {
  const missing = [];
  if (!entity.title) missing.push('title');
  if (!entity.sectionId) missing.push('section');
  if (!entity.categoryIds?.length) missing.push('category');
  if (!entity.keywords?.length) missing.push('keywords');
  const files = await prisma.manuscriptFile.count({ where: { manuscriptId: entity.id, purpose: 'SUBMISSION' } });
  if (!files) missing.push('manuscript file');
  // every mandatory checklist item (configured in masters) must be ticked
  const mandatory = await prisma.masterItem.findMany({ where: { type: { code: { in: ['SUBMISSION_CHECKLIST', 'COPYRIGHT_STATEMENT', 'COI_STATEMENT'] } }, active: true, archived: false } });
  const ticked = new Set((entity.checklist?.items || []).map(String));
  const unticked = mandatory.filter((m) => m.meta?.mandatory !== false && !ticked.has(String(m.id)));
  if (unticked.length) missing.push(`${unticked.length} mandatory declaration(s)`);
  if (missing.length) throw bad(`Submission incomplete: ${missing.join(', ')}`);
});

registerGuard('REQUIRE_REJECTION_REASON', async ({ data }) => {
  if (!data.rejectionReasonId) throw bad('Select a rejection reason');
});

registerGuard('MS_ASSIGNMENT_VALID', async ({ entity, data }) => {
  const reviewerIds = (data.reviewerIds || []).map(Number);
  if (new Set(reviewerIds).size < 2) throw bad('Assign at least 2 reviewers');
  if (!data.copyEditorIds?.length) throw bad('Assign a copy editor');
  if (!data.publisherIds?.length) throw bad('Assign a publisher');
  const reviewers = await prisma.user.findMany({ where: { id: { in: reviewerIds }, active: true, roles: { some: { role: { code: 'REVIEWER' } } } } });
  if (reviewers.length !== reviewerIds.length) throw bad('One or more selected users are not active reviewers');
  for (const r of reviewers) if (await isAuthor(entity, r)) throw bad('An author/co-author cannot review their own manuscript');
});

async function enteredStateAt(entity) {
  const h = await prisma.workflowHistory.findFirst({ where: { entityType: 'MANUSCRIPT', entityId: entity.id, toState: entity.status }, orderBy: { id: 'desc' } });
  return h?.createdAt || entity.createdAt;
}
function filePresentGuard(purpose, message) {
  return async ({ entity }) => {
    const since = await enteredStateAt(entity);
    const n = await prisma.manuscriptFile.count({ where: { manuscriptId: entity.id, purpose, createdAt: { gte: since } } });
    if (!n) throw bad(message);
  };
}
registerGuard('MS_BLINDED_FILE_PRESENT', filePresentGuard('BLINDED_FOR_REVIEW', 'Upload the anonymised (blinded) manuscript for reviewers first'));
registerGuard('MS_FINAL_FILE_PRESENT', filePresentGuard('FINAL', 'Upload the final manuscript first'));
registerGuard('MS_COPYEDIT_FILE_PRESENT', filePresentGuard('COPYEDITED', 'Upload the copy-edited manuscript first'));
registerGuard('MS_REVISION_RESPONSE_PRESENT', async ({ entity }) => {
  const since = await enteredStateAt(entity);
  const [file, resp] = await Promise.all([
    prisma.manuscriptFile.count({ where: { manuscriptId: entity.id, purpose: 'REVISION', createdAt: { gte: since } } }),
    prisma.authorResponse.count({ where: { manuscriptId: entity.id, round: entity.round } }),
  ]);
  if (!file) throw bad('Upload the revised manuscript');
  if (!resp) throw bad('Respond to each reviewer comment before resubmitting');
});

registerGuard('MS_ESCALATE_VALID', async ({ entity, data }) => {
  const target = await prisma.user.findUnique({ where: { id: Number(data.toUserId) || 0 }, include: { roles: { include: { role: true } } } });
  if (!target || !target.active) throw bad('Select an editor to escalate to');
  if (!target.roles.some((r) => EDITORIAL.includes(r.role.code))) throw bad('Escalation is only possible to an editor');
  if (await isAuthor(entity, target)) throw bad('Cannot escalate to an author or co-author of this manuscript');
});

// ── effects ──────────────────────────────────────────────────────────────────
registerEffect('MS_ON_SUBMIT', async ({ entity }) => {
  // BR (EIC #6): if an EIC is an author/co-author, an Editorial Board Member acts as interim EIC.
  const eics = await prisma.user.findMany({ where: { active: true, roles: { some: { role: { code: 'EIC' } } } } });
  const conflicted = [];
  for (const u of eics) if (await isAuthor(entity, u)) conflicted.push(u.id);
  const patch = { submittedAt: entity.submittedAt || new Date() };
  if (conflicted.length && conflicted.length === eics.length) {
    const ebms = await prisma.user.findMany({ where: { active: true, roles: { some: { role: { code: 'EDITORIAL_BOARD' } } } } });
    const eligible = [];
    for (const u of ebms) if (!(await isAuthor(entity, u))) eligible.push(u);
    if (eligible.length) {
      // least-loaded EBM
      const loads = await Promise.all(eligible.map((u) => prisma.manuscript.count({ where: { handlingEditorId: u.id, status: { notIn: ['PUBLISHED', 'REJECTED', 'WITHDRAWN'] } } })));
      const pick = eligible[loads.indexOf(Math.min(...loads))];
      patch.handlingEditorId = pick.id;
      patch.isInterimHandled = true;
    }
  }
  await prisma.manuscript.update({ where: { id: entity.id }, data: patch });
  if (patch.handlingEditorId) {
    await prisma.workflowTask.updateMany({ where: { entityType: 'MANUSCRIPT', entityId: entity.id, closedAt: null }, data: { assigneeUserId: patch.handlingEditorId } });
    await notifyUser(patch.handlingEditorId, { title: `Interim Editor-in-Chief: ${entity.code}`, body: `You have been assigned as Interim Editor-in-Chief for manuscript ${entity.code} because the Editor-in-Chief is an author.`, link: `/app/manuscripts/${entity.id}` });
  }
});

registerEffect('MS_CLAIM', async ({ entity, user }) => {
  if (entity.handlingEditorId && entity.handlingEditorId !== user.id) throw bad('This task has already been claimed');
  await prisma.manuscript.update({ where: { id: entity.id }, data: { handlingEditorId: user.id } });
  await prisma.workflowTask.updateMany({ where: { entityType: 'MANUSCRIPT', entityId: entity.id, closedAt: null }, data: { claimedById: user.id, assigneeUserId: user.id } });
}, { phase: 'pre' });

registerEffect('MS_ESCALATE', async (ctx) => {
  const to = Number(ctx.data.toUserId);
  ctx.entityPatch = { handlingEditorId: to };
  ctx.historyData = { escalatedTo: to };
  await prisma.workflowTask.updateMany({ where: { entityType: 'MANUSCRIPT', entityId: ctx.entity.id, closedAt: null }, data: { assigneeUserId: to, claimedById: to } });
  await notifyUser(to, { title: `Task escalated: ${ctx.entity.code}`, body: `Manuscript ${ctx.entity.code} has been escalated to you.\nReason: ${ctx.remarks}`, link: `/app/manuscripts/${ctx.entity.id}` });
}, { phase: 'pre' });

registerEffect('MS_SET_REJECTION', async (ctx) => {
  ctx.entityPatch = { rejectionReasonId: Number(ctx.data.rejectionReasonId), rejectionStage: ctx.entity.status === 'SUBMITTED' ? 'SCREENING' : 'REVIEW', decidedAt: new Date() };
}, { phase: 'pre' });

registerEffect('MS_SET_REVISION_MAJOR', async (ctx) => { ctx.entityPatch = { revisionType: 'MAJOR' }; }, { phase: 'pre' });
registerEffect('MS_SET_REVISION_MINOR', async (ctx) => { ctx.entityPatch = { revisionType: 'MINOR' }; }, { phase: 'pre' });
registerEffect('MS_SET_ACCEPTED', async (ctx) => { ctx.entityPatch = { decidedAt: new Date() }; }, { phase: 'pre' });

registerEffect('MS_ASSIGN_TEAM', async (ctx) => {
  const { entity, data, user } = ctx;
  const reviewerIds = [...new Set(data.reviewerIds.map(Number))];
  ctx.entityPatch = {
    copyEditorIds: data.copyEditorIds.map(Number),
    publisherIds: data.publisherIds.map(Number),
    handlingEditorId: entity.handlingEditorId || user.id,
    ...(data.sectionId ? { sectionId: Number(data.sectionId) } : {}),
    ...(data.categoryIds?.length ? { categoryIds: data.categoryIds.map(Number) } : {}),
  };
  await createReviewAssignments(entity, reviewerIds, entity.round, data.remarks || ctx.remarks);
}, { phase: 'pre' });

async function createReviewAssignments(entity, reviewerIds, round, eicRemarks) {
  let i = 0;
  for (const reviewerId of reviewerIds) {
    i += 1;
    await prisma.reviewAssignment.upsert({
      where: { manuscriptId_reviewerId_round: { manuscriptId: entity.id, reviewerId, round } },
      update: { status: 'ASSIGNED', eicRemarks },
      create: { manuscriptId: entity.id, reviewerId, round, alias: `Reviewer ${i}`, eicRemarks },
    });
  }
}

registerEffect('MS_NEW_ROUND', async (ctx) => {
  const { entity, data } = ctx;
  const nextRound = entity.round + 1;
  const prev = entity.reviews.filter((r) => r.round === entity.round && r.status !== 'CANCELLED');
  const ids = data.reviewerIds?.length ? data.reviewerIds.map(Number) : prev.map((r) => r.reviewerId);
  if (ids.length < 1) throw bad('No reviewers to forward to');
  ctx.entityPatch = { round: nextRound, revisionType: null };
  // keep the same anonymous alias for continuing reviewers
  let i = 0;
  for (const reviewerId of ids) {
    i += 1;
    const alias = prev.find((p) => p.reviewerId === reviewerId)?.alias || `Reviewer ${i}`;
    await prisma.reviewAssignment.upsert({
      where: { manuscriptId_reviewerId_round: { manuscriptId: entity.id, reviewerId, round: nextRound } },
      update: { status: 'ASSIGNED' },
      create: { manuscriptId: entity.id, reviewerId, round: nextRound, alias, eicRemarks: ctx.remarks },
    });
  }
}, { phase: 'pre' });

registerEffect('MS_OPEN_REVIEW_TASKS', async ({ entity }) => {
  const tat = await prisma.tatSetting.findFirst({ where: { key: 'MS_REVIEW', active: true } });
  const dueAt = tat ? await addWorkingDays(new Date(), tat.workingDays) : null;
  for (const r of entity.reviews.filter((x) => x.round === entity.round && x.status === 'ASSIGNED')) {
    await prisma.reviewAssignment.update({ where: { id: r.id }, data: { dueAt } });
    await prisma.workflowTask.create({ data: { entityType: 'REVIEW', entityId: r.id, state: 'REVIEW', assigneeRole: 'REVIEWER', assigneeUserId: r.reviewerId, tatKey: tat ? 'MS_REVIEW' : null, dueAt } });
    // reviewers receive the manuscript code + title only – never author identity
    await notifyUser(r.reviewerId, { title: `Review request: ${entity.code}`, body: `You have been assigned to review manuscript ${entity.code} "${entity.title}".${dueAt ? `\nDue: ${dueAt.toDateString()}` : ''}`, link: `/app/reviews/${r.id}` });
  }
});

registerEffect('MS_CREATE_AUTHOR_ACCOUNT', async ({ entity }) => {
  // BR (EIC #4): the author's account is created after the manuscript is accepted at screening.
  if (entity.submitterId) return;
  const info = entity.authorInfo || {};
  let user = await prisma.user.findFirst({ where: { OR: [{ email: info.email }, ...(info.cid ? [{ cid: info.cid }] : [])] } });
  const authorRole = await prisma.role.findUnique({ where: { code: 'AUTHOR' } });
  let tempPassword = null;
  if (!user) {
    tempPassword = crypto.randomBytes(9).toString('base64url');
    user = await prisma.user.create({
      data: {
        isBhutanese: !!info.isBhutanese, cid: info.cid || null, email: info.email, name: info.name,
        country: info.country, agency: info.agency, affiliation: info.affiliation, academicQualification: info.academicQualification,
        orcid: info.orcid, contactCountryCode: info.contactCountryCode, contactNumber: info.contactNumber, alternativeEmail: info.alternativeEmail,
        identitySource: info.identitySource || 'MANUAL', lockedFields: info.lockedFields || [],
        passwordHash: await bcrypt.hash(tempPassword, 12), mustChangePassword: true,
      },
    });
  }
  await prisma.userRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: authorRole.id } }, update: {}, create: { userId: user.id, roleId: authorRole.id } });
  await prisma.manuscript.update({ where: { id: entity.id }, data: { submitterId: user.id } });
  await prisma.workflowTask.updateMany({ where: { entityType: 'MANUSCRIPT', entityId: entity.id, closedAt: null, assigneeRole: 'owner' }, data: { assigneeUserId: user.id } });
  await notifyUser(user, {
    title: 'Your BJAS author account',
    body: tempPassword
      ? `Your manuscript ${entity.code} passed initial screening and an author account has been created.\nLogin email: ${user.email}\nTemporary password: ${tempPassword}\nYou will be asked to change it at first login. Bhutanese users may also log in with Bhutan NDI.`
      : `Your manuscript ${entity.code} passed initial screening and is now linked to your existing BJAS account.`,
    link: `/app/manuscripts/${entity.id}`,
  });
});

registerEffect('MS_CONSENT_ACCEPT', async (ctx) => { ctx.entityPatch = { publicationConsent: 'ACCEPTED' }; }, { phase: 'pre' });
registerEffect('MS_CONSENT_DECLINE', async (ctx) => { ctx.entityPatch = { publicationConsent: 'DECLINED' }; }, { phase: 'pre' });

module.exports = { isAuthor, load, createReviewAssignments };
