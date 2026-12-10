// Reviewer workspace – double-blind: author identity is never returned here
const router = require('express').Router();
const prisma = require('../lib/prisma');
const { ah, bad, forbidden, notFound } = require('../lib/errors');
const { audit } = require('../lib/audit');
const { notifyUser } = require('../lib/notify');
const { requireRole } = require('../middleware/auth');
const { checkAllReviewsIn } = require('./manuscripts');

const SECTIONS = ['title', 'overallWriteup', 'abstract', 'keywords', 'introduction', 'materialsMethods', 'resultsDiscussion', 'figures', 'tables', 'conclusion', 'references', 'generalComments'];
const RECS = ['ACCEPT', 'MAJOR', 'MINOR', 'REJECT'];

async function mine(req) {
  const ra = await prisma.reviewAssignment.findUnique({ where: { id: Number(req.params.id) }, include: { manuscript: true } });
  if (!ra) throw notFound();
  if (ra.reviewerId !== req.user.id) throw forbidden();
  return ra;
}

router.get('/', requireRole('REVIEWER'), ah(async (req, res) => {
  const rows = await prisma.reviewAssignment.findMany({ where: { reviewerId: req.user.id, status: { not: 'CANCELLED' } }, include: { manuscript: { select: { id: true, code: true, title: true, status: true, round: true } } }, orderBy: { createdAt: 'desc' } });
  res.json(rows.map((r) => ({ id: r.id, round: r.round, status: r.status, alias: r.alias, dueAt: r.dueAt, submittedAt: r.submittedAt, recommendation: r.recommendation, overdue: r.status === 'ASSIGNED' && r.dueAt && r.dueAt < new Date(), manuscript: { id: r.manuscript.id, code: r.manuscript.code, title: r.manuscript.title, isResubmission: r.round > 1 } })));
}));

router.get('/:id', requireRole('REVIEWER'), ah(async (req, res) => {
  const ra = await mine(req);
  const ms = ra.manuscript;
  const [files, responses, masters] = await Promise.all([
    prisma.manuscriptFile.findMany({ where: { manuscriptId: ms.id, OR: [{ purpose: 'BLINDED_FOR_REVIEW' }, { purpose: 'REVIEWED', uploadedById: req.user.id }] }, orderBy: { createdAt: 'asc' } }),
    prisma.authorResponse.findMany({ where: { manuscriptId: ms.id, round: { lt: ra.round } } }),
    prisma.masterItem.findMany({ where: { id: { in: [ms.sectionId, ...ms.categoryIds].filter(Boolean) } } }),
  ]);
  const previous = await prisma.reviewAssignment.findMany({ where: { manuscriptId: ms.id, reviewerId: req.user.id, round: { lt: ra.round } }, orderBy: { round: 'asc' } });
  res.json({
    id: ra.id, round: ra.round, status: ra.status, alias: ra.alias, dueAt: ra.dueAt, submittedAt: ra.submittedAt,
    eicRemarks: ra.eicRemarks, comments: ra.comments || {}, recommendation: ra.recommendation, reviewedFileId: ra.reviewedFileId,
    manuscript: {
      id: ms.id, code: ms.code, title: ms.title, subtitle: ms.subtitle, abstract: ms.abstract, keywords: ms.keywords,
      section: masters.find((m) => m.id === ms.sectionId)?.label, categories: ms.categoryIds.map((id) => masters.find((m) => m.id === id)?.label).filter(Boolean),
    },
    files: files.map((f) => ({ id: f.id, purpose: f.purpose, round: f.round, originalName: f.originalName, createdAt: f.createdAt })),
    previousReviews: previous.map((p) => ({ round: p.round, comments: p.comments, recommendation: p.recommendation })),
    authorResponses: responses.map((r) => ({ round: r.round, responses: (r.responses || []).filter((x) => x.reviewAlias === ra.alias) })),
    sections: SECTIONS,
  });
}));

router.put('/:id', requireRole('REVIEWER'), ah(async (req, res) => {
  const ra = await mine(req);
  if (ra.status !== 'ASSIGNED') throw bad('This review has already been submitted');
  const comments = Object.fromEntries(SECTIONS.map((k) => [k, String(req.body.comments?.[k] || '')]));
  await prisma.reviewAssignment.update({ where: { id: ra.id }, data: { comments, recommendation: RECS.includes(req.body.recommendation) ? req.body.recommendation : null } });
  res.json({ ok: true, savedAt: new Date() });
}));

router.post('/:id/submit', requireRole('REVIEWER'), ah(async (req, res) => {
  const ra = await mine(req);
  if (ra.status !== 'ASSIGNED') throw bad('This review has already been submitted');
  if (ra.manuscript.status !== 'UNDER_REVIEW' || ra.round !== ra.manuscript.round) throw bad('This manuscript is no longer under review');
  const task = await prisma.workflowTask.findFirst({ where: { entityType: 'REVIEW', entityId: ra.id, closedAt: null } });
  if (task?.dueAt && task.dueAt < new Date()) {
    const tat = await prisma.tatSetting.findFirst({ where: { key: 'MS_REVIEW' } });
    if (tat?.lockOnExpiry) throw forbidden('The review period has expired. Please contact the editorial office.');
  }
  const recommendation = req.body.recommendation;
  if (!RECS.includes(recommendation)) throw bad('Select a recommendation');
  const file = await prisma.manuscriptFile.findFirst({ where: { manuscriptId: ra.manuscriptId, purpose: 'REVIEWED', uploadedById: req.user.id, round: ra.round }, orderBy: { id: 'desc' } });
  if (!file) throw bad('Upload the reviewed manuscript before submitting');
  const comments = Object.fromEntries(SECTIONS.map((k) => [k, String(req.body.comments?.[k] ?? ra.comments?.[k] ?? '')]));
  await prisma.reviewAssignment.update({ where: { id: ra.id }, data: { status: 'SUBMITTED', recommendation, comments, reviewedFileId: file.id, submittedAt: new Date() } });
  await prisma.workflowTask.updateMany({ where: { entityType: 'REVIEW', entityId: ra.id, closedAt: null }, data: { closedAt: new Date(), closedById: req.user.id, outcome: recommendation } });
  await prisma.workflowHistory.create({ data: { entityType: 'MANUSCRIPT', entityId: ra.manuscriptId, fromState: 'UNDER_REVIEW', toState: 'UNDER_REVIEW', action: 'REVIEW_SUBMITTED', actorId: req.user.id, actorRole: 'REVIEWER', remarks: `${ra.alias}: ${recommendation}` } });
  await audit(req, 'REVIEW_SUBMITTED', { entityType: 'MANUSCRIPT', entityId: ra.manuscriptId, meta: { reviewId: ra.id, recommendation } });
  const ms = ra.manuscript;
  const editors = ms.handlingEditorId ? [ms.handlingEditorId] : (await prisma.user.findMany({ where: { roles: { some: { role: { code: 'EIC' } } }, active: true }, select: { id: true } })).map((u) => u.id);
  for (const id of editors) await notifyUser(id, { title: `Review received: ${ms.code}`, body: `${ra.alias} has submitted a review (${recommendation}) for ${ms.code}.`, link: `/app/manuscripts/${ms.id}` });
  await checkAllReviewsIn(ra.manuscriptId);
  res.json({ ok: true });
}));

module.exports = router;
