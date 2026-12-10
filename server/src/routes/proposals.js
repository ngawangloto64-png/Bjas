// Research Proposal Management (LRTC / LRAC)
const router = require('express').Router();
const path = require('path');
const PDFDocument = require('pdfkit');
const prisma = require('../lib/prisma');
const config = require('../lib/config');
const { ah, bad, forbidden, notFound } = require('../lib/errors');
const { audit } = require('../lib/audit');
const { nextCode } = require('../lib/ids');
const { uploader } = require('../lib/upload');
const { requireAuth } = require('../middleware/auth');
const engine = require('../workflow/engine');
const { load } = require('../workflow/proposal');

const OVERSIGHT = ['MEMBER_SECRETARY', 'LRAC_MEMBER_SECRETARY', 'SYSTEM_ADMIN', 'MANAGEMENT'];

async function access(p, req) {
  if (p.submitterId === req.user.id) return 'owner';
  if (p.status === 'DRAFT') return null; // BR #3: drafts are invisible to MS & committees
  if (OVERSIGHT.includes(req.activeRole)) {
    if (req.activeRole === 'LRAC_MEMBER_SECRETARY' && p.type !== 'EXTERNAL') return null;
    return 'staff';
  }
  if (p.committee.some((c) => c.userId === req.user.id)) return 'committee';
  return null;
}

function listWhere(req) {
  const u = req.user;
  switch (req.activeRole) {
    case 'MEMBER_SECRETARY': case 'SYSTEM_ADMIN': case 'MANAGEMENT': return { status: { not: 'DRAFT' } };
    case 'LRAC_MEMBER_SECRETARY': return { type: 'EXTERNAL', status: { in: ['LRAC_SETUP', 'LRAC_REVIEW', 'LRAC_ENDORSEMENT', 'APPROVED', 'REJECTED', 'REVISION_REQUIRED'] } };
    case 'COMMITTEE_MEMBER': return { status: { not: 'DRAFT' }, committee: { some: { userId: u.id } } };
    default: return { submitterId: u.id };
  }
}

const getOr404 = async (id) => { const p = await load(Number(id)); if (!p) throw notFound(); return p; };

router.get('/', requireAuth, ah(async (req, res) => {
  const { q, status, type, thematicAreaId, from, to, agency, fundingTypeId, page = 1, pageSize = 20 } = req.query;
  const where = { AND: [listWhere(req)] };
  if (q) where.AND.push({ OR: [{ code: { contains: q, mode: 'insensitive' } }, { title: { contains: q, mode: 'insensitive' } }, { researcher: { path: ['name'], string_contains: q } }] });
  if (status) where.AND.push({ status: { in: String(status).split(',') } });
  if (type) where.AND.push({ type });
  if (thematicAreaId) where.AND.push({ thematicAreaIds: { has: Number(thematicAreaId) } });
  if (from) where.AND.push({ createdAt: { gte: new Date(from) } });
  if (to) where.AND.push({ createdAt: { lte: new Date(to) } });
  if (agency) where.AND.push({ researcher: { path: ['agency'], string_contains: agency } });
  if (fundingTypeId) where.AND.push({ funding: { array_contains: [{ fundingTypeId: Number(fundingTypeId) }] } });
  const [total, rows, def] = await Promise.all([
    prisma.proposal.count({ where }),
    prisma.proposal.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: (page - 1) * pageSize, take: Number(pageSize), include: { committee: true } }),
    engine.definition('PROPOSAL'),
  ]);
  const tasks = await prisma.workflowTask.findMany({ where: { entityType: 'PROPOSAL', entityId: { in: rows.map((r) => r.id) }, closedAt: null } });
  res.json({
    total,
    rows: rows.map((r) => {
      const st = def.states.find((s) => s.code === r.status);
      const task = tasks.find((t) => t.entityId === r.id);
      return { id: r.id, code: r.code, title: r.title, type: r.type, status: r.status, statusLabel: r.submitterId === req.user.id ? st?.publicLabel : st?.label, researcher: r.researcher?.name, agency: r.researcher?.agency, totalFunding: r.totalFunding, version: r.version, submittedAt: r.submittedAt, updatedAt: r.updatedAt, dueAt: task?.dueAt, overdue: !!(task?.dueAt && task.dueAt < new Date()), myCommitteeRoles: r.committee.filter((c) => c.userId === req.user.id).map((c) => `${c.committee} ${c.role}`) };
    }),
  });
}));

router.get('/:id', requireAuth, ah(async (req, res) => {
  const p = await getOr404(req.params.id);
  const acc = await access(p, req);
  if (!acc) throw forbidden();
  const [history, versions, def] = await Promise.all([
    engine.history('PROPOSAL', p.id),
    prisma.proposalVersion.findMany({ where: { proposalId: p.id }, orderBy: { version: 'asc' }, select: { id: true, version: true, createdAt: true, uploadedById: true } }),
    engine.definition('PROPOSAL'),
  ]);
  const userIds = [...new Set([...p.committee.map((c) => c.userId), ...history.map((h) => h.actorId), ...versions.map((v) => v.uploadedById)].filter(Boolean))];
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, designation: true, agency: true } });
  const uname = (id) => users.find((u) => u.id === id)?.name;
  const st = def.states.find((s) => s.code === p.status);
  const task = await prisma.workflowTask.findFirst({ where: { entityType: 'PROPOSAL', entityId: p.id, closedAt: null } });
  res.json({
    ...p,
    statusLabel: acc === 'owner' ? st?.publicLabel : st?.label,
    access: acc,
    committee: p.committee.map((c) => ({ ...c, name: uname(c.userId) })),
    files: p.files.map((f) => ({ id: f.id, kind: f.kind, version: f.version, originalName: f.originalName, size: f.size, createdAt: f.createdAt, uploadedBy: uname(f.uploadedById) })),
    versions: versions.map((v) => ({ ...v, uploadedBy: uname(v.uploadedById) })),
    history: history.map((h) => ({ id: h.id, at: h.createdAt, action: h.action, fromState: h.fromState, toState: h.toState, remarks: h.remarks, actor: uname(h.actorId) || h.actorRole, data: h.data })),
    dueAt: task?.dueAt,
    actions: await engine.availableActions('PROPOSAL', p, req),
  });
}));

router.get('/:id/versions/:version', requireAuth, ah(async (req, res) => {
  const p = await getOr404(req.params.id);
  if (!(await access(p, req))) throw forbidden();
  const v = await prisma.proposalVersion.findUnique({ where: { proposalId_version: { proposalId: p.id, version: Number(req.params.version) } } });
  if (!v) throw notFound();
  res.json(v);
}));

function pick(b) {
  const funding = (b.funding || []).map((f) => ({ fundingTypeId: f.fundingTypeId ? Number(f.fundingTypeId) : null, donorName: f.donorName || null, currencyId: f.currencyId ? Number(f.currencyId) : null, amount: Math.max(0, Number(f.amount) || 0) }));
  if ((b.funding || []).some((f) => Number(f.amount) < 0)) throw bad('Funding amount cannot be negative');
  const pct = (v) => (v === '' || v == null ? null : Number(v));
  for (const c of b.coResearchers || []) if (c.timeAllocation !== '' && c.timeAllocation != null && !(Number(c.timeAllocation) > 0 && Number(c.timeAllocation) <= 100)) throw bad('Time allocation must be between 1 and 100');
  if (b.periodFrom && b.periodTo && new Date(b.periodTo) <= new Date(b.periodFrom)) throw bad('Research period "To" must be later than "From"');
  if (b.aiUsed && b.aiPercent != null && b.aiPercent !== '' && !(Number(b.aiPercent) > 0 && Number(b.aiPercent) <= 100)) throw bad('AI percentage must be between 1 and 100');
  return {
    type: ['INTERNAL', 'EXTERNAL'].includes(b.type) ? b.type : 'INTERNAL',
    title: String(b.title || '').trim(),
    periodFrom: b.periodFrom ? new Date(b.periodFrom) : null,
    periodTo: b.periodTo ? new Date(b.periodTo) : null,
    thematicAreaIds: (b.thematicAreaIds || []).map(Number),
    researcher: b.researcher || {},
    coResearchers: b.coResearchers || [],
    funding,
    totalFunding: funding.reduce((s, f) => s + f.amount, 0),
    ethicalClearance: !!b.ethicalClearance,
    ethicsTypes: b.ethicalClearance ? (b.ethicsTypes || []).filter((x) => ['ANIMAL', 'HUMAN'].includes(x)) : [],
    form3: b.ethicalClearance && (b.ethicsTypes || []).includes('ANIMAL') ? b.form3 || {} : null,
    materialTransfer: !!b.materialTransfer,
    aiUsed: !!b.aiUsed,
    aiPercent: b.aiUsed ? pct(b.aiPercent) : null,
    aiCategoryId: b.aiUsed && b.aiCategoryId ? Number(b.aiCategoryId) : null,
    aiDeclaration: b.aiUsed ? !!b.aiDeclaration : false,
  };
}

router.post('/', requireAuth, ah(async (req, res) => {
  const data = pick(req.body || {});
  // BR #1 – Proposal ID generated on first save
  const code = await nextCode('BJAS-RP', 'proposal');
  const p = await prisma.proposal.create({ data: { ...data, title: data.title || 'Untitled proposal', code, submitterId: req.user.id } });
  await prisma.workflowHistory.create({ data: { entityType: 'PROPOSAL', entityId: p.id, toState: 'DRAFT', action: 'CREATE', actorId: req.user.id, actorRole: req.activeRole } });
  await audit(req, 'PROPOSAL_CREATE', { entityType: 'PROPOSAL', entityId: p.id });
  res.status(201).json({ id: p.id, code: p.code });
}));

const EDITABLE = ['DRAFT', 'RETURNED', 'REVISION_REQUIRED'];
router.put('/:id', requireAuth, ah(async (req, res) => {
  const p = await getOr404(req.params.id);
  if (p.submitterId !== req.user.id || !EDITABLE.includes(p.status)) throw forbidden('This proposal cannot be edited at this stage');
  const data = pick(req.body || {});
  await prisma.proposal.update({ where: { id: p.id }, data });
  await audit(req, 'PROPOSAL_UPDATE', { entityType: 'PROPOSAL', entityId: p.id });
  res.json({ ok: true });
}));

router.post('/:id/actions/:action', requireAuth, ah(async (req, res) => {
  const { remarks, data } = req.body || {};
  const r = await engine.transition({ entityType: 'PROPOSAL', entityId: Number(req.params.id), action: req.params.action, req, remarks, data: data || {} });
  res.json({ id: r.id, status: r.status });
}));

// ── files ────────────────────────────────────────────────────────────────────
const upload = uploader({ kinds: ['word', 'pdf', 'image', 'data'], maxMb: 30 });
router.post('/:id/files', requireAuth, upload.array('files', 10), ah(async (req, res) => {
  const p = await getOr404(req.params.id);
  const kind = String(req.body.kind || 'PROPOSAL');
  const acc = await access(p, req);
  const ownerKinds = ['PROPOSAL', 'HUMAN_CLEARANCE', 'MTA', 'AUTHORITY_APPROVAL'];
  const isOwnerUpload = acc === 'owner' && EDITABLE.includes(p.status) && ownerKinds.includes(kind);
  // committee Member Secretaries upload the revised/annotated proposal when returning for revision
  const isCommitteeUpload = kind === 'REVISED_BY_COMMITTEE' && p.committee.some((c) => c.userId === req.user.id && c.role === 'MS');
  if (!isOwnerUpload && !isCommitteeUpload) throw forbidden('You cannot upload this file at this stage');
  if (kind === 'PROPOSAL' && req.files.some((f) => !['.doc', '.docx', '.odt'].includes(path.extname(f.originalname).toLowerCase()))) throw bad('The proposal document must be a Word file');
  const out = [];
  for (const f of req.files || []) {
    out.push(await prisma.proposalFile.create({ data: { proposalId: p.id, kind, version: p.version, path: path.basename(f.path), originalName: f.originalname, mimeType: f.mimetype, size: f.size, uploadedById: req.user.id } }));
  }
  await audit(req, 'PROPOSAL_FILE_UPLOAD', { entityType: 'PROPOSAL', entityId: p.id, meta: { kind, files: out.map((o) => o.originalName) } });
  res.status(201).json(out);
}));

router.delete('/:id/files/:fileId', requireAuth, ah(async (req, res) => {
  const p = await getOr404(req.params.id);
  const f = p.files.find((x) => x.id === Number(req.params.fileId));
  if (!f || p.submitterId !== req.user.id || !EDITABLE.includes(p.status) || f.version !== p.version) throw forbidden();
  await prisma.proposalFile.delete({ where: { id: f.id } });
  res.json({ ok: true });
}));

router.get('/:id/files/:fileId/download', requireAuth, ah(async (req, res) => {
  const p = await getOr404(req.params.id);
  if (!(await access(p, req))) throw forbidden();
  const f = p.files.find((x) => x.id === Number(req.params.fileId));
  if (!f) throw notFound();
  res.download(path.join(config.uploadDir, f.path), f.originalName);
}));

// committee recommendation notes captured by the Member Secretary (offline review)
router.post('/:id/committee-notes', requireAuth, ah(async (req, res) => {
  const p = await getOr404(req.params.id);
  const isMs = p.committee.some((c) => c.userId === req.user.id && c.role === 'MS');
  if (!isMs) throw forbidden();
  await prisma.workflowHistory.create({ data: { entityType: 'PROPOSAL', entityId: p.id, fromState: p.status, toState: p.status, action: 'COMMITTEE_NOTES', actorId: req.user.id, actorRole: req.activeRole, remarks: req.body.notes } });
  res.json({ ok: true });
}));

// ── endorsement letter (rendered from the frozen template snapshot) ─────────
router.get('/:id/endorsement.pdf', requireAuth, ah(async (req, res) => {
  const p = await getOr404(req.params.id);
  if (!(await access(p, req))) throw forbidden();
  if (p.status !== 'APPROVED' || !p.endorsementLetter) throw bad('No endorsement letter available');
  const L = p.endorsementLetter;
  const t = L.template || {};
  const doc = new PDFDocument({ size: t.paperSize || 'A4', layout: t.paperOrientation || 'portrait', margin: 60 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="Endorsement-${p.code}.pdf"`);
  doc.pipe(res);
  const img = (file, x, y, w) => { try { if (file) doc.image(path.join(config.uploadDir, file), x, y, { width: w }); } catch { /* missing image */ } };
  if (t.borderImage) img(t.borderImage, 0, 0, doc.page.width);
  else doc.rect(25, 25, doc.page.width - 50, doc.page.height - 50).lineWidth(2).stroke('#1f4e79');
  img(t.leftLogo, 60, 50, 70);
  img(t.rightLogo, doc.page.width - 130, 50, 70);
  doc.moveDown(4).font('Helvetica-Bold').fontSize(18).fillColor('#1f4e79').text(t.title || 'Endorsement of Research Proposal', { align: 'center' });
  doc.moveDown(2).font('Helvetica').fontSize(11).fillColor('#000');
  const row = (k, v) => doc.font('Helvetica-Bold').text(`${k}: `, { continued: true }).font('Helvetica').text(v ?? '-');
  row('Proposal ID', L.proposalCode);
  row('Research title', L.title);
  row('Proposal type', L.type === 'EXTERNAL' ? 'External (International)' : 'Internal (National)');
  row('Principal researcher', L.researcher);
  row('Agency', L.agency);
  row('Research period', `${L.periodFrom ? new Date(L.periodFrom).toDateString() : '-'} to ${L.periodTo ? new Date(L.periodTo).toDateString() : '-'}`);
  row('Total funding', String(L.totalFunding ?? 0));
  row('Endorsed on', new Date(L.endorsedAt).toDateString());
  doc.moveDown(1.5).font('Helvetica').text(t.declarationStatement || '', { align: 'justify' });
  doc.moveDown(4);
  img(t.signature, 60, doc.y, 120);
  img(t.signatureSeal, 200, doc.y - 10, 80);
  doc.moveDown(5).font('Helvetica-Bold').text(t.signatoryName || L.endorsedBy || '');
  if (t.signatoryDesignation) doc.font('Helvetica').text(t.signatoryDesignation);
  doc.fontSize(8).fillColor('#666').text(`Template v${L.templateVersion ?? '-'} · Generated by BJAS`, 60, doc.page.height - 60);
  doc.end();
  await audit(req, 'ENDORSEMENT_LETTER_VIEW', { entityType: 'PROPOSAL', entityId: p.id });
}));

module.exports = router;
