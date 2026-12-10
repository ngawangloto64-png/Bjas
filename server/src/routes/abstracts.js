// Abstracts & Events Management
const express = require('express');
const path = require('path');
const prisma = require('../lib/prisma');
const config = require('../lib/config');
const { ah, bad, forbidden, notFound } = require('../lib/errors');
const { audit } = require('../lib/audit');
const { nextCode } = require('../lib/ids');
const { uploader } = require('../lib/upload');
const { notifyUser } = require('../lib/notify');
const { requireAuth, requireRole } = require('../middleware/auth');
const engine = require('../workflow/engine');
const { load } = require('../workflow/abstract');

const events = express.Router();
const abstracts = express.Router();
const MANAGERS = ['SYSTEM_ADMIN', 'ABSTRACT_MANAGER'];

async function notifyAllUsers(payload) {
  const users = await prisma.user.findMany({ where: { active: true }, select: { id: true, email: true, active: true } });
  for (const u of users) await notifyUser(u, payload);
}

// ── events / calls for abstracts ─────────────────────────────────────────────
function pickEvent(b) {
  const d = (v) => (v ? new Date(v) : null);
  const ev = {
    eventTypeId: b.eventTypeId ? Number(b.eventTypeId) : null, title: String(b.title || '').trim(), description: String(b.description || ''), venue: String(b.venue || ''),
    eventFrom: d(b.eventFrom), eventTo: d(b.eventTo), openDate: d(b.openDate), closeDate: d(b.closeDate),
    screeningDeadline: d(b.screeningDeadline), reviewDeadline: d(b.reviewDeadline), validityYears: b.validityYears ? Number(b.validityYears) : 3,
  };
  if (!ev.title || !ev.description || !ev.venue || !ev.eventFrom || !ev.eventTo || !ev.openDate || !ev.closeDate) throw bad('Event, dates, description and venue are required');
  if (ev.eventTo < ev.eventFrom) throw bad('Event "To" date must be after "From" date');
  if (ev.closeDate <= ev.openDate) throw bad('Submission closing date must be after the opening date');
  return ev;
}

events.get('/', requireAuth, ah(async (req, res) => {
  const rows = await prisma.event.findMany({ orderBy: { createdAt: 'desc' }, include: { _count: { select: { abstracts: true } } } });
  const counts = await prisma.abstract.groupBy({ by: ['eventId', 'status'], _count: true });
  const now = new Date();
  res.json(rows
    .filter((e) => MANAGERS.includes(req.activeRole) || e.isPublished)
    .map((e) => ({ ...e, isOpen: e.isPublished && now >= e.openDate && now <= e.closeDate, daysToClose: Math.ceil((e.closeDate - now) / 86400000), statusCounts: Object.fromEntries(counts.filter((c) => c.eventId === e.id).map((c) => [c.status, c._count])) })));
}));

events.get('/:id', requireAuth, ah(async (req, res) => {
  const e = await prisma.event.findUnique({ where: { id: Number(req.params.id) } });
  if (!e || (!e.isPublished && !MANAGERS.includes(req.activeRole))) throw notFound();
  const now = new Date();
  res.json({ ...e, isOpen: e.isPublished && now >= e.openDate && now <= e.closeDate });
}));

events.post('/', requireRole(...MANAGERS), ah(async (req, res) => {
  const data = pickEvent(req.body);
  const e = await prisma.event.create({ data: { ...data, code: await nextCode('BJAS-EV', 'event'), createdById: req.user.id } });
  await audit(req, 'EVENT_CREATE', { entityType: 'EVENT', entityId: e.id, after: data });
  res.status(201).json(e);
}));

events.put('/:id', requireRole(...MANAGERS), ah(async (req, res) => {
  const before = await prisma.event.findUnique({ where: { id: Number(req.params.id) } });
  if (!before) throw notFound();
  const data = pickEvent({ ...before, ...req.body });
  const extended = before.isPublished && data.closeDate.getTime() !== before.closeDate.getTime();
  if (extended && !String(req.body.reason || '').trim()) throw bad('A reason is required when changing the deadline of a published call');
  const e = await prisma.event.update({ where: { id: before.id }, data });
  await audit(req, extended ? 'EVENT_DEADLINE_EXTENDED' : 'EVENT_UPDATE', { entityType: 'EVENT', entityId: e.id, before, after: data, meta: { reason: req.body.reason } });
  if (extended && data.closeDate > before.closeDate) {
    await notifyAllUsers({ title: `Deadline extended: ${e.title}`, body: `The closing date for abstract submissions to "${e.title}" has been extended to ${e.closeDate.toDateString()}.`, link: '/app/abstracts/new' });
  }
  res.json(e);
}));

events.post('/:id/publish', requireRole(...MANAGERS), ah(async (req, res) => {
  const e = await prisma.event.update({ where: { id: Number(req.params.id) }, data: { isPublished: true } });
  // linked into the announcement module & public web page (BR Admin #3)
  await prisma.announcement.create({ data: { type: 'CALL_FOR_ABSTRACTS', title: `Call for abstracts: ${e.title}`, body: `${e.description}\n\nVenue: ${e.venue}\nEvent: ${e.eventFrom.toDateString()} – ${e.eventTo.toDateString()}\nSubmissions open ${e.openDate.toDateString()} and close ${e.closeDate.toDateString()}.`, eventId: e.id, publishTo: e.closeDate, createdById: req.user.id } });
  await notifyAllUsers({ title: `Call for abstracts: ${e.title}`, body: `Submissions are open from ${e.openDate.toDateString()} to ${e.closeDate.toDateString()}.`, link: '/app/abstracts/new' });
  await audit(req, 'EVENT_PUBLISHED', { entityType: 'EVENT', entityId: e.id });
  res.json(e);
}));

events.post('/:id/publish-accepted', requireRole(...MANAGERS), ah(async (req, res) => {
  const e = await prisma.event.update({ where: { id: Number(req.params.id) }, data: { acceptedListPublished: !!req.body.published } });
  await audit(req, 'EVENT_ACCEPTED_LIST', { entityType: 'EVENT', entityId: e.id, meta: { published: e.acceptedListPublished } });
  res.json(e);
}));

// ── abstracts ────────────────────────────────────────────────────────────────
async function access(a, req) {
  if (a.submitterId === req.user.id) return 'owner';
  if (a.status === 'DRAFT') return null;
  if (MANAGERS.includes(req.activeRole) || req.activeRole === 'MANAGEMENT') return 'staff';
  if (a.committee.some((c) => c.userId === req.user.id)) return 'committee';
  return null;
}
function listWhere(req) {
  if (MANAGERS.includes(req.activeRole) || req.activeRole === 'MANAGEMENT') return { status: { not: 'DRAFT' } };
  if (req.activeRole === 'ABSTRACT_COMMITTEE') return { status: { not: 'DRAFT' }, committee: { some: { userId: req.user.id } } };
  return { submitterId: req.user.id };
}
const getOr404 = async (id) => { const a = await load(Number(id)); if (!a) throw notFound(); return a; };

abstracts.get('/', requireAuth, ah(async (req, res) => {
  const { q, eventId, status, categoryId, from, to } = req.query;
  const where = { AND: [listWhere(req)] };
  if (q) where.AND.push({ OR: [{ code: { contains: q, mode: 'insensitive' } }, { title: { contains: q, mode: 'insensitive' } }, { authorInfo: { path: ['name'], string_contains: q } }] });
  if (eventId) where.AND.push({ eventId: Number(eventId) });
  if (status) where.AND.push({ status: { in: String(status).split(',') } });
  if (categoryId) where.AND.push({ categoryIds: { has: Number(categoryId) } });
  if (from) where.AND.push({ createdAt: { gte: new Date(from) } });
  if (to) where.AND.push({ createdAt: { lte: new Date(to) } });
  const [rows, def] = await Promise.all([
    prisma.abstract.findMany({ where, orderBy: { updatedAt: 'desc' }, include: { event: { select: { id: true, title: true } }, committee: true } }),
    engine.definition('ABSTRACT'),
  ]);
  const tasks = await prisma.workflowTask.findMany({ where: { entityType: 'ABSTRACT', entityId: { in: rows.map((r) => r.id) }, closedAt: null } });
  res.json(rows.map((a) => {
    const st = def.states.find((s) => s.code === a.status);
    const task = tasks.find((t) => t.entityId === a.id);
    return { id: a.id, code: a.code, title: a.title, status: a.status, statusLabel: a.submitterId === req.user.id ? st?.publicLabel : st?.label, event: a.event, author: a.authorInfo?.name, categoryIds: a.categoryIds, submittedAt: a.submittedAt, updatedAt: a.updatedAt, dueAt: task?.dueAt, overdue: !!(task?.dueAt && task.dueAt < new Date()), myCommitteeRole: a.committee.find((c) => c.userId === req.user.id)?.role };
  }));
}));

abstracts.get('/:id', requireAuth, ah(async (req, res) => {
  const a = await getOr404(req.params.id);
  const acc = await access(a, req);
  if (!acc) throw forbidden();
  const [history, def] = await Promise.all([engine.history('ABSTRACT', a.id), engine.definition('ABSTRACT')]);
  const users = await prisma.user.findMany({ where: { id: { in: [...a.committee.map((c) => c.userId), ...history.map((h) => h.actorId)].filter(Boolean) } }, select: { id: true, name: true } });
  const uname = (id) => users.find((u) => u.id === id)?.name;
  const st = def.states.find((s) => s.code === a.status);
  const task = await prisma.workflowTask.findFirst({ where: { entityType: 'ABSTRACT', entityId: a.id, closedAt: null } });
  res.json({
    ...a, access: acc, statusLabel: acc === 'owner' ? st?.publicLabel : st?.label, dueAt: task?.dueAt,
    committee: a.committee.map((c) => ({ ...c, name: uname(c.userId) })),
    history: history.map((h) => ({ id: h.id, at: h.createdAt, action: h.action, toState: h.toState, remarks: h.remarks, actor: uname(h.actorId) || h.actorRole })),
    actions: await engine.availableActions('ABSTRACT', a, req),
  });
}));

function pickAbstract(b) {
  return {
    authorInfo: b.authorInfo || {}, coAuthors: (b.coAuthors || []).filter((c) => c.email), title: String(b.title || '').trim().toUpperCase(),
    body: b.body || null, categoryIds: (b.categoryIds || []).map(Number), yearOfPublication: Number(b.yearOfPublication) || new Date().getFullYear(),
  };
}
async function titleLimit() {
  const s = await prisma.systemSetting.findUnique({ where: { key: 'abstractTitleMaxLength' } });
  return Number(s?.value ?? 250);
}

abstracts.post('/', requireAuth, ah(async (req, res) => {
  const event = await prisma.event.findUnique({ where: { id: Number(req.body.eventId) } });
  const now = new Date();
  if (!event || !event.isPublished || now < event.openDate || now > event.closeDate) throw bad('Abstracts can only be submitted against an open call within its submission window');
  const data = pickAbstract(req.body);
  if (data.title.length > (await titleLimit())) throw bad(`Title exceeds the maximum length of ${await titleLimit()} characters`);
  const a = await prisma.abstract.create({ data: { ...data, eventId: event.id, submitterId: req.user.id, code: await nextCode('BJAS-AB', 'abstract') } });
  await prisma.workflowHistory.create({ data: { entityType: 'ABSTRACT', entityId: a.id, toState: 'DRAFT', action: 'CREATE', actorId: req.user.id, actorRole: req.activeRole } });
  res.status(201).json({ id: a.id, code: a.code });
}));

abstracts.put('/:id', requireAuth, ah(async (req, res) => {
  const a = await getOr404(req.params.id);
  if (a.submitterId === req.user.id && a.status === 'DRAFT') {
    const data = pickAbstract(req.body);
    if (data.title.length > (await titleLimit())) throw bad('Title is too long');
    await prisma.abstract.update({ where: { id: a.id }, data });
  } else if (MANAGERS.includes(req.activeRole) && req.body.categoryIds) {
    // BR Abstract Manager #4 – edit category
    await prisma.abstract.update({ where: { id: a.id }, data: { categoryIds: req.body.categoryIds.map(Number) } });
    await audit(req, 'ABSTRACT_CATEGORY_CHANGED', { entityType: 'ABSTRACT', entityId: a.id, before: { categoryIds: a.categoryIds }, after: { categoryIds: req.body.categoryIds } });
  } else throw forbidden();
  res.json({ ok: true });
}));

abstracts.post('/:id/actions/:action', requireAuth, ah(async (req, res) => {
  const { remarks, data } = req.body || {};
  const r = await engine.transition({ entityType: 'ABSTRACT', entityId: Number(req.params.id), action: req.params.action, req, remarks, data: data || {} });
  res.json({ id: r.id, status: r.status });
}));

const upload = uploader({ kinds: ['word', 'pdf'], maxMb: 10 });
abstracts.post('/:id/file', requireAuth, upload.single('file'), ah(async (req, res) => {
  const a = await getOr404(req.params.id);
  if (a.submitterId !== req.user.id || a.status !== 'DRAFT') throw forbidden();
  if (!req.file) throw bad('No file uploaded');
  await prisma.abstract.update({ where: { id: a.id }, data: { filePath: path.basename(req.file.path), fileName: req.file.originalname } });
  res.json({ fileName: req.file.originalname });
}));

abstracts.get('/:id/file', requireAuth, ah(async (req, res) => {
  const a = await getOr404(req.params.id);
  if (!(await access(a, req)) || !a.filePath) throw forbidden();
  res.download(path.join(config.uploadDir, a.filePath), a.fileName);
}));

module.exports = { events, abstracts };
