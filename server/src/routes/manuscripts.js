// Journal Management – manuscripts, files, double-blind reviews
const router = require('express').Router();
const path = require('path');
const prisma = require('../lib/prisma');
const config = require('../lib/config');
const { ah, bad, forbidden, notFound } = require('../lib/errors');
const { audit } = require('../lib/audit');
const { nextCode } = require('../lib/ids');
const { uploader } = require('../lib/upload');
const { anonymiseFile } = require('../lib/anonymise');
const { notifyUser } = require('../lib/notify');
const { addWorkingDays } = require('../lib/workingDays');
const { requireAuth, requireUserOrGuest } = require('../middleware/auth');
const engine = require('../workflow/engine');
const { isAuthor, load } = require('../workflow/manuscript');

const EDITOR_ROLES = ['EIC', 'EDITORIAL_BOARD', 'SYSTEM_ADMIN', 'MANAGEMENT'];
const PRE_DECISION = ['SUBMITTED', 'UNDER_REVIEW', 'EDITOR_DECISION'];

// ── visibility helpers ───────────────────────────────────────────────────────
function authorWhere(user) {
  const email = (user.email || '').toLowerCase();
  return {
    OR: [
      ...(user.id ? [{ submitterId: user.id }] : []),
      { authorInfo: { path: ['email'], equals: email } },
      { contributors: { some: { email: { equals: email, mode: 'insensitive' } } } },
      ...(user.cid ? [{ contributors: { some: { cid: user.cid } } }] : []),
    ],
  };
}

function listWhere(req) {
  const u = req.user;
  switch (req.activeRole) {
    case 'GUEST':
    case 'AUTHOR':
      return authorWhere(u);
    case 'EIC':
    case 'EDITORIAL_BOARD':
      return { status: { not: 'DRAFT' }, NOT: authorWhere(u) };
    case 'REVIEWER':
      return { reviews: { some: { reviewerId: u.id, status: { not: 'CANCELLED' } } } };
    case 'COPY_EDITOR':
      return { copyEditorIds: { has: u.id }, status: { not: 'DRAFT' } };
    case 'PUBLISHER':
      return { OR: [{ publisherIds: { has: u.id } }, { status: { in: ['READY_TO_PUBLISH', 'PUBLISHED'] } }] };
    case 'SYSTEM_ADMIN':
    case 'MANAGEMENT':
      return { status: { not: 'DRAFT' } };
    default:
      return { id: -1 };
  }
}

async function viewerType(ms, req) {
  if (await isAuthor(ms, req.user)) return 'author';
  const r = req.activeRole;
  if (EDITOR_ROLES.includes(r)) return 'editor';
  if (r === 'REVIEWER' && ms.reviews.some((x) => x.reviewerId === req.user.id && x.status !== 'CANCELLED')) return 'reviewer';
  if (r === 'COPY_EDITOR' && ms.copyEditorIds.includes(req.user.id)) return 'copyeditor';
  if (r === 'PUBLISHER' && (ms.publisherIds.includes(req.user.id) || ['READY_TO_PUBLISH', 'PUBLISHED'].includes(ms.status))) return 'publisher';
  return null;
}

function authorVisibleRounds(ms) {
  const rounds = new Set();
  for (let r = 1; r < ms.round; r++) rounds.add(r);
  if (!PRE_DECISION.includes(ms.status)) rounds.add(ms.round);
  return rounds;
}

async function serialize(ms, req) {
  const vt = await viewerType(ms, req);
  if (!vt) throw forbidden();
  const [files, responses, historyRows, def, masters] = await Promise.all([
    prisma.manuscriptFile.findMany({ where: { manuscriptId: ms.id }, orderBy: { createdAt: 'asc' } }),
    prisma.authorResponse.findMany({ where: { manuscriptId: ms.id }, orderBy: { round: 'asc' } }),
    engine.history('MANUSCRIPT', ms.id),
    engine.definition('MANUSCRIPT'),
    prisma.masterItem.findMany({ where: { id: { in: [ms.sectionId, ...ms.categoryIds, ms.rejectionReasonId].filter(Boolean) } } }),
  ]);
  const label = (id) => masters.find((m) => m.id === id)?.label;
  const state = def.states.find((s) => s.code === ms.status);
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set([...ms.reviews.map((r) => r.reviewerId), ...historyRows.map((h) => h.actorId), ms.handlingEditorId, ...ms.copyEditorIds, ...ms.publisherIds].filter(Boolean))] } }, select: { id: true, name: true, email: true } });
  const uname = (id) => users.find((u) => u.id === id)?.name;
  const task = await prisma.workflowTask.findFirst({ where: { entityType: 'MANUSCRIPT', entityId: ms.id, closedAt: null }, orderBy: { id: 'desc' } });

  const base = {
    id: ms.id, code: ms.code, title: ms.title, subtitle: ms.subtitle, abstract: ms.abstract, keywords: ms.keywords,
    sectionId: ms.sectionId, section: label(ms.sectionId), categoryIds: ms.categoryIds, categories: ms.categoryIds.map(label).filter(Boolean),
    status: ms.status, statusLabel: vt === 'author' ? state?.publicLabel || state?.label : state?.label, round: ms.round, revisionType: ms.revisionType,
    submittedAt: ms.submittedAt, createdAt: ms.createdAt, updatedAt: ms.updatedAt, viewerType: vt,
    dueAt: vt === 'author' && task?.assigneeRole !== 'owner' ? null : task?.dueAt,
  };

  if (vt === 'reviewer') {
    const mine = ms.reviews.filter((r) => r.reviewerId === req.user.id);
    return {
      ...base,
      files: files.filter((f) => f.purpose === 'BLINDED_FOR_REVIEW' || (f.purpose === 'REVIEWED' && f.uploadedById === req.user.id)).map(fileOut(false)),
      myReviews: mine.map((r) => ({ id: r.id, round: r.round, status: r.status, alias: r.alias, eicRemarks: r.eicRemarks, comments: r.comments, recommendation: r.recommendation, dueAt: r.dueAt, submittedAt: r.submittedAt })),
      authorResponses: responses.map((r) => ({ round: r.round, responses: (r.responses || []).filter((x) => mine.some((m) => m.alias === x.reviewAlias)) })),
    };
  }

  const isEditor = vt === 'editor';
  const visibleRounds = isEditor ? null : authorVisibleRounds(ms);
  const reviews = ms.reviews
    .filter((r) => r.status === 'SUBMITTED' && (isEditor || vt !== 'author' || visibleRounds.has(r.round)))
    .map((r) => ({
      id: r.id, round: r.round, alias: r.alias, recommendation: r.recommendation, comments: r.comments, eicNotes: r.eicNotes, reviewedFileId: r.reviewedFileId, submittedAt: r.submittedAt,
      ...(isEditor ? { reviewerId: r.reviewerId, reviewerName: uname(r.reviewerId), eicRemarks: r.eicRemarks } : {}),
    }));

  const fileFilter = (f) => {
    if (isEditor) return true;
    if (f.purpose === 'BLINDED_FOR_REVIEW') return false;
    if (f.purpose === 'REVIEWED') return vt !== 'author' || visibleRounds.has(f.round);
    return true;
  };

  const out = {
    ...base,
    authorInfo: ms.authorInfo, isBhutanese: ms.isBhutanese, contributors: ms.contributors,
    checklist: ms.checklist, commentsToEditor: ms.commentsToEditor, publicationConsent: ms.publicationConsent,
    rejectionReason: label(ms.rejectionReasonId), rejectionStage: ms.rejectionStage,
    files: files.filter(fileFilter).map(fileOut(isEditor, ms.reviews)),
    reviews,
    authorResponses: responses,
    history: historyRows.map((h) => ({
      id: h.id, at: h.createdAt, action: h.action, fromState: h.fromState, toState: h.toState, remarks: h.remarks,
      actor: isEditor ? uname(h.actorId) || h.actorRole : actorLabelForOthers(h.actorRole),
    })),
  };
  if (isEditor) {
    Object.assign(out, {
      handlingEditorId: ms.handlingEditorId, handlingEditor: uname(ms.handlingEditorId), isInterimHandled: ms.isInterimHandled,
      copyEditorIds: ms.copyEditorIds, copyEditors: ms.copyEditorIds.map(uname), publisherIds: ms.publisherIds, publishers: ms.publisherIds.map(uname),
      assignments: ms.reviews.map((r) => ({ id: r.id, round: r.round, reviewerId: r.reviewerId, reviewerName: uname(r.reviewerId), alias: r.alias, status: r.status, dueAt: r.dueAt, submittedAt: r.submittedAt, recommendation: r.recommendation })),
      task: task && { assigneeRole: task.assigneeRole, assigneeUserId: task.assigneeUserId, claimedById: task.claimedById, dueAt: task.dueAt },
      rejectionReasonId: ms.rejectionReasonId,
    });
  }
  return out;
}

function actorLabelForOthers(role) {
  return { REVIEWER: 'Reviewer', EIC: 'Editorial Office', EDITORIAL_BOARD: 'Editorial Office', SYSTEM: 'System', COPY_EDITOR: 'Copy Editor', PUBLISHER: 'Publisher', AUTHOR: 'Author', GUEST: 'Author' }[role] || 'Editorial Office';
}

function fileOut(showUploader, reviews = []) {
  return (f) => ({
    id: f.id, purpose: f.purpose, round: f.round, fileType: f.fileTypeLabel, originalName: f.purpose === 'REVIEWED' && !showUploader ? `${reviews.find((r) => r.reviewedFileId === f.id)?.alias || 'Reviewer'} – reviewed manuscript${path.extname(f.originalName)}` : f.originalName,
    size: f.size, createdAt: f.createdAt, version: f.version,
    ...(showUploader ? { uploadedById: f.uploadedById, uploadedRole: f.uploadedRole } : {}),
  });
}

async function getOr404(id) {
  const ms = await load(Number(id));
  if (!ms) throw notFound();
  return ms;
}

// ── list / detail ────────────────────────────────────────────────────────────
router.get('/', requireUserOrGuest, ah(async (req, res) => {
  const { q, status, sectionId, categoryId, from, to, isBhutanese, page = 1, pageSize = 20 } = req.query;
  const where = { AND: [listWhere(req)] };
  if (q) where.AND.push({ OR: [{ code: { contains: q, mode: 'insensitive' } }, { title: { contains: q, mode: 'insensitive' } }, ...(req.activeRole === 'REVIEWER' ? [] : [{ contributors: { some: { name: { contains: q, mode: 'insensitive' } } } }])] });
  if (status) where.AND.push({ status: { in: String(status).split(',') } });
  if (sectionId) where.AND.push({ sectionId: Number(sectionId) });
  if (categoryId) where.AND.push({ categoryIds: { has: Number(categoryId) } });
  if (from) where.AND.push({ createdAt: { gte: new Date(from) } });
  if (to) where.AND.push({ createdAt: { lte: new Date(to) } });
  if (isBhutanese !== undefined && isBhutanese !== '' && req.activeRole !== 'REVIEWER') where.AND.push({ isBhutanese: isBhutanese === 'true' });
  const [total, rows, def] = await Promise.all([
    prisma.manuscript.count({ where }),
    prisma.manuscript.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: (page - 1) * pageSize, take: Number(pageSize), include: { reviews: true } }),
    engine.definition('MANUSCRIPT'),
  ]);
  const tasks = await prisma.workflowTask.findMany({ where: { entityType: 'MANUSCRIPT', entityId: { in: rows.map((r) => r.id) }, closedAt: null } });
  const masters = await prisma.masterItem.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => [r.sectionId, ...r.categoryIds]).filter(Boolean))] } } });
  const lbl = (id) => masters.find((m) => m.id === id)?.label;
  const hideAuthor = req.activeRole === 'REVIEWER';
  res.json({
    total,
    rows: rows.map((r) => {
      const st = def.states.find((s) => s.code === r.status);
      const task = tasks.find((t) => t.entityId === r.id);
      const myReview = r.reviews.find((x) => x.reviewerId === req.user.id && x.round === r.round);
      return {
        id: r.id, code: r.code, title: r.title, status: r.status,
        statusLabel: ['AUTHOR', 'GUEST'].includes(req.activeRole) ? st?.publicLabel : st?.label,
        section: lbl(r.sectionId), categories: r.categoryIds.map(lbl).filter(Boolean), round: r.round,
        submittedAt: r.submittedAt, updatedAt: r.updatedAt, dueAt: task?.dueAt, overdue: !!(task?.dueAt && task.dueAt < new Date()),
        ...(hideAuthor ? { reviewId: myReview?.id, reviewStatus: myReview?.status, reviewDue: myReview?.dueAt } : { correspondingAuthor: r.authorInfo?.name, isBhutanese: r.isBhutanese }),
      };
    }),
  });
}));

router.get('/:id', requireUserOrGuest, ah(async (req, res) => {
  const ms = await getOr404(req.params.id);
  const data = await serialize(ms, req);
  const actions = data.viewerType === 'reviewer' ? [] : await engine.availableActions('MANUSCRIPT', ms, req);
  res.json({ ...data, actions });
}));

// ── create / update draft ────────────────────────────────────────────────────
function pickManuscript(b) {
  return {
    title: b.title?.trim(), subtitle: b.subtitle || null, abstract: b.abstract || null,
    sectionId: b.sectionId ? Number(b.sectionId) : null,
    categoryIds: (b.categoryIds || []).map(Number),
    keywords: (b.keywords || []).map((k) => String(k).trim()).filter(Boolean),
    checklist: b.checklist || undefined,
    commentsToEditor: b.commentsToEditor || null,
  };
}
function pickAuthorInfo(b, req) {
  const a = b.authorInfo || {};
  const info = {
    isBhutanese: !!a.isBhutanese, cid: a.cid || null, name: a.name, email: (a.email || req.user.email || '').toLowerCase(), alternativeEmail: a.alternativeEmail || null,
    country: a.country, agency: a.agency || null, affiliation: a.affiliation || null, academicQualification: a.academicQualification || null,
    orcid: a.orcid || null, contactCountryCode: a.contactCountryCode, contactNumber: a.contactNumber, lockedFields: a.lockedFields || [],
    identitySource: a.identitySource || 'MANUAL',
  };
  if (info.orcid && !/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(info.orcid)) throw bad('ORCID iD must be in the format 0000-0000-0000-0000');
  if (req.user.isGuest && info.email !== req.user.email) throw bad('The corresponding author email must match the verified email');
  if (req.guest?.ndi?.cid) Object.assign(info, { isBhutanese: true, cid: req.guest.ndi.cid, name: req.guest.ndi.name, identitySource: 'NDI' });
  return info;
}
async function saveContributors(manuscriptId, list = []) {
  await prisma.manuscriptContributor.deleteMany({ where: { manuscriptId } });
  let i = 0;
  for (const c of list) {
    if (!c.name || !c.email) continue;
    await prisma.manuscriptContributor.create({ data: { manuscriptId, isBhutanese: !!c.isBhutanese, cid: c.cid || null, name: c.name, email: c.email.toLowerCase(), affiliation: c.affiliation || null, orcid: c.orcid || null, isCorresponding: !!c.isCorresponding, inBrowseList: c.inBrowseList !== false, sortOrder: i++ } });
  }
}

router.post('/', requireUserOrGuest, ah(async (req, res) => {
  const b = req.body || {};
  const authorInfo = pickAuthorInfo(b, req);
  if (!authorInfo.name || !authorInfo.email || !authorInfo.country) throw bad('Corresponding author name, email and country are required');
  const code = await nextCode('BJAS-MS', 'manuscript');
  const ms = await prisma.manuscript.create({
    data: { code, ...pickManuscript(b), title: b.title?.trim() || 'Untitled manuscript', authorInfo, isBhutanese: authorInfo.isBhutanese, submitterId: req.user.isGuest ? null : req.user.id },
  });
  await saveContributors(ms.id, b.contributors);
  await engine.openTaskForState('MANUSCRIPT', ms, await engine.definition('MANUSCRIPT'), engine.adapters.MANUSCRIPT);
  await prisma.workflowHistory.create({ data: { entityType: 'MANUSCRIPT', entityId: ms.id, toState: 'DRAFT', action: 'CREATE', actorId: req.user.id || null, actorRole: req.activeRole } });
  await audit(req, 'MANUSCRIPT_CREATE', { entityType: 'MANUSCRIPT', entityId: ms.id });
  res.status(201).json({ id: ms.id, code: ms.code });
}));

router.put('/:id', requireUserOrGuest, ah(async (req, res) => {
  const ms = await getOr404(req.params.id);
  const author = await isAuthor(ms, req.user);
  const b = req.body || {};
  let data;
  if (author && ms.status === 'DRAFT') {
    const authorInfo = pickAuthorInfo(b, req);
    data = { ...pickManuscript(b), authorInfo, isBhutanese: authorInfo.isBhutanese };
    await saveContributors(ms.id, b.contributors);
  } else if (!author && ['EIC', 'EDITORIAL_BOARD'].includes(req.activeRole) && !['PUBLISHED', 'REJECTED', 'WITHDRAWN'].includes(ms.status)) {
    // BR EIC #2 – the editor may change section/category
    data = { ...(b.sectionId ? { sectionId: Number(b.sectionId) } : {}), ...(b.categoryIds ? { categoryIds: b.categoryIds.map(Number) } : {}) };
  } else throw forbidden('This manuscript can no longer be edited');
  const updated = await prisma.manuscript.update({ where: { id: ms.id }, data });
  await audit(req, 'MANUSCRIPT_UPDATE', { entityType: 'MANUSCRIPT', entityId: ms.id, before: { title: ms.title, sectionId: ms.sectionId, categoryIds: ms.categoryIds }, after: { title: updated.title, sectionId: updated.sectionId, categoryIds: updated.categoryIds } });
  res.json({ ok: true });
}));

// ── workflow actions ─────────────────────────────────────────────────────────
router.post('/:id/actions/:action', requireUserOrGuest, ah(async (req, res) => {
  const { remarks, data } = req.body || {};
  const result = await engine.transition({ entityType: 'MANUSCRIPT', entityId: Number(req.params.id), action: req.params.action, req, remarks, data: data || {} });
  res.json({ id: result.id, status: result.status });
}));

// ── files ────────────────────────────────────────────────────────────────────
const upload = uploader({ kinds: ['word', 'pdf', 'data', 'image'], maxMb: 50 });

router.post('/:id/files', requireUserOrGuest, upload.array('files', 10), ah(async (req, res) => {
  const ms = await getOr404(req.params.id);
  const vt = await viewerType(ms, req);
  const purpose = String(req.body.purpose || 'SUBMISSION');
  const allowedFor = {
    author: { SUBMISSION: ['DRAFT'], REVISION: ['REVISION_REQUIRED'] },
    editor: { BLINDED_FOR_REVIEW: ['SUBMITTED', 'REVISION_SUBMITTED'], FINAL: ['ACCEPTED'], EIC_ANNOTATED: ['EDITOR_DECISION', 'REVISION_SUBMITTED', 'ACCEPTED'] },
    reviewer: { REVIEWED: ['UNDER_REVIEW'] },
    copyeditor: { COPYEDITED: ['COPY_EDITING'] },
  };
  if (!allowedFor[vt]?.[purpose]?.includes(ms.status)) throw forbidden(`You cannot upload a ${purpose.toLowerCase().replace(/_/g, ' ')} file at this stage`);
  if (!req.files?.length) throw bad('No file uploaded');
  if (purpose === 'SUBMISSION' || purpose === 'REVISION') {
    const bad1 = req.files.find((f) => !['.doc', '.docx', '.odt'].includes(path.extname(f.originalname).toLowerCase()) && (req.body.fileTypeLabel || 'Article Text') === 'Article Text');
    if (bad1) throw bad('The article text must be a Microsoft Word or OpenOffice document');
  }
  const myReview = vt === 'reviewer' ? ms.reviews.find((r) => r.reviewerId === req.user.id && r.round === ms.round) : null;
  const created = [];
  const fileTypeIds = [].concat(req.body.fileTypeId || []);
  const fileTypeLabels = [].concat(req.body.fileTypeLabel || []);
  for (const [i, f] of req.files.entries()) {
    if (purpose === 'BLINDED_FOR_REVIEW') await anonymiseFile(f.path, 'BJAS');
    if (purpose === 'REVIEWED') await anonymiseFile(f.path, myReview?.alias || 'Reviewer');
    const prev = await prisma.manuscriptFile.count({ where: { manuscriptId: ms.id, purpose } });
    created.push(await prisma.manuscriptFile.create({
      data: {
        manuscriptId: ms.id, purpose, round: ms.round, path: path.basename(f.path), originalName: f.originalname, mimeType: f.mimetype, size: f.size,
        fileTypeId: fileTypeIds[i] ? Number(fileTypeIds[i]) : null, fileTypeLabel: fileTypeLabels[i] || fileTypeLabels[0] || null,
        uploadedById: req.user.id || null, uploadedRole: req.activeRole, version: prev + 1,
      },
    }));
  }
  await audit(req, 'MANUSCRIPT_FILE_UPLOAD', { entityType: 'MANUSCRIPT', entityId: ms.id, meta: { purpose, files: created.map((c) => c.originalName) } });
  res.status(201).json(created.map(fileOut(vt === 'editor', ms.reviews)));
}));

router.delete('/:id/files/:fileId', requireUserOrGuest, ah(async (req, res) => {
  const ms = await getOr404(req.params.id);
  const f = await prisma.manuscriptFile.findFirst({ where: { id: Number(req.params.fileId), manuscriptId: ms.id } });
  if (!f) throw notFound();
  const vt = await viewerType(ms, req);
  if (!(vt === 'author' && ms.status === 'DRAFT' && f.purpose === 'SUBMISSION')) throw forbidden('Only draft submission files can be removed');
  await prisma.manuscriptFile.delete({ where: { id: f.id } });
  res.json({ ok: true });
}));

router.get('/:id/files/:fileId/download', requireUserOrGuest, ah(async (req, res) => {
  const ms = await getOr404(req.params.id);
  const data = await serialize(ms, req); // enforces visibility rules
  const visible = data.files.find((f) => f.id === Number(req.params.fileId));
  if (!visible) throw forbidden();
  const f = await prisma.manuscriptFile.findUnique({ where: { id: visible.id } });
  await audit(req, 'MANUSCRIPT_FILE_DOWNLOAD', { entityType: 'MANUSCRIPT', entityId: ms.id, meta: { fileId: f.id } });
  res.download(path.join(config.uploadDir, f.path), visible.originalName);
}));

// ── author responses to reviewer comments ────────────────────────────────────
router.post('/:id/responses', requireUserOrGuest, ah(async (req, res) => {
  const ms = await getOr404(req.params.id);
  if (!(await isAuthor(ms, req.user)) || ms.status !== 'REVISION_REQUIRED') throw forbidden();
  const responses = (req.body.responses || []).filter((r) => r.response?.trim());
  if (!responses.length) throw bad('Provide at least one response');
  const existing = await prisma.authorResponse.findFirst({ where: { manuscriptId: ms.id, round: ms.round } });
  if (existing) await prisma.authorResponse.update({ where: { id: existing.id }, data: { responses } });
  else await prisma.authorResponse.create({ data: { manuscriptId: ms.id, round: ms.round, responses } });
  res.json({ ok: true });
}));

// ── EIC: notes on a review (forwarded to the author) & reviewer management ───
router.put('/:id/reviews/:reviewId/eic-notes', requireAuth, ah(async (req, res) => {
  const ms = await getOr404(req.params.id);
  if ((await viewerType(ms, req)) !== 'editor') throw forbidden();
  await prisma.reviewAssignment.update({ where: { id: Number(req.params.reviewId) }, data: { eicNotes: req.body.eicNotes || null } });
  res.json({ ok: true });
}));

router.post('/:id/reviewers', requireAuth, ah(async (req, res) => {
  // add a replacement reviewer while under review
  const ms = await getOr404(req.params.id);
  if ((await viewerType(ms, req)) !== 'editor' || ms.status !== 'UNDER_REVIEW') throw forbidden();
  const reviewerId = Number(req.body.reviewerId);
  const reviewer = await prisma.user.findFirst({ where: { id: reviewerId, active: true, roles: { some: { role: { code: 'REVIEWER' } } } } });
  if (!reviewer || (await isAuthor(ms, reviewer))) throw bad('Invalid reviewer');
  const n = ms.reviews.filter((r) => r.round === ms.round).length + 1;
  const ra = await prisma.reviewAssignment.create({ data: { manuscriptId: ms.id, reviewerId, round: ms.round, alias: `Reviewer ${n}`, eicRemarks: req.body.remarks || null } });
  const fresh = await load(ms.id);
  const tat = await prisma.tatSetting.findFirst({ where: { key: 'MS_REVIEW', active: true } });
  const dueAt = tat ? await addWorkingDays(new Date(), tat.workingDays) : null;
  await prisma.reviewAssignment.update({ where: { id: ra.id }, data: { dueAt } });
  await prisma.workflowTask.create({ data: { entityType: 'REVIEW', entityId: ra.id, state: 'REVIEW', assigneeRole: 'REVIEWER', assigneeUserId: reviewerId, tatKey: tat ? 'MS_REVIEW' : null, dueAt } });
  await notifyUser(reviewerId, { title: `Review request: ${fresh.code}`, body: `You have been assigned to review manuscript ${fresh.code} "${fresh.title}".`, link: `/app/reviews/${ra.id}` });
  await audit(req, 'REVIEWER_ADDED', { entityType: 'MANUSCRIPT', entityId: ms.id, meta: { reviewerId } });
  res.status(201).json({ id: ra.id });
}));

router.delete('/:id/reviewers/:reviewId', requireAuth, ah(async (req, res) => {
  const ms = await getOr404(req.params.id);
  if ((await viewerType(ms, req)) !== 'editor' || ms.status !== 'UNDER_REVIEW') throw forbidden();
  const ra = ms.reviews.find((r) => r.id === Number(req.params.reviewId) && r.status === 'ASSIGNED');
  if (!ra) throw bad('Only pending review assignments can be cancelled');
  await prisma.reviewAssignment.update({ where: { id: ra.id }, data: { status: 'CANCELLED' } });
  await prisma.workflowTask.updateMany({ where: { entityType: 'REVIEW', entityId: ra.id, closedAt: null }, data: { closedAt: new Date(), outcome: 'CANCELLED' } });
  await audit(req, 'REVIEWER_CANCELLED', { entityType: 'MANUSCRIPT', entityId: ms.id, meta: { reviewId: ra.id } });
  await checkAllReviewsIn(ms.id);
  res.json({ ok: true });
}));

async function checkAllReviewsIn(manuscriptId) {
  const ms = await load(manuscriptId);
  const current = ms.reviews.filter((r) => r.round === ms.round && r.status !== 'CANCELLED');
  if (ms.status === 'UNDER_REVIEW' && current.length && current.every((r) => r.status === 'SUBMITTED')) {
    await engine.transition({ entityType: 'MANUSCRIPT', entityId: ms.id, action: 'ALL_REVIEWS_IN', system: true });
  }
}

module.exports = router;
module.exports.checkAllReviewsIn = checkAllReviewsIn;
module.exports.serialize = serialize;
