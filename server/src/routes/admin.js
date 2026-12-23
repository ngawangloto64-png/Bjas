// Roles & permissions, Master management, TAT, holidays, settings, workflow config,
// endorsement templates, CMS/announcements, audit trail, notifications.
const express = require('express');
const path = require('path');
const prisma = require('../lib/prisma');
const { ah, bad, notFound } = require('../lib/errors');
const { audit } = require('../lib/audit');
const { uploader } = require('../lib/upload');
const { invalidate: invalidateCalendar } = require('../lib/workingDays');
const { requireAuth, requirePerm, requireRole } = require('../middleware/auth');
const engine = require('../workflow/engine');

const router = express.Router();

// ── roles & permissions (5.1.6) ──────────────────────────────────────────────
router.get('/roles', requireAuth, ah(async (_req, res) => {
  res.json(await prisma.role.findMany({ include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } }, orderBy: { name: 'asc' } }));
}));
router.get('/permissions', requirePerm('roles', 'read'), ah(async (_req, res) => res.json(await prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { action: 'asc' }] }))));
router.post('/roles', requirePerm('roles', 'create'), ah(async (req, res) => {
  const code = String(req.body.code || '').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  if (!code || !req.body.name) throw bad('Code and name are required');
  const r = await prisma.role.create({ data: { code, name: req.body.name, description: req.body.description || null } });
  await audit(req, 'ROLE_CREATE', { entityType: 'ROLE', entityId: r.id, after: r });
  res.status(201).json(r);
}));
router.put('/roles/:id', requirePerm('roles', 'update'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const before = await prisma.role.findUnique({ where: { id }, include: { permissions: true } });
  const r = await prisma.role.update({ where: { id }, data: { name: req.body.name, description: req.body.description, active: req.body.active } });
  if (Array.isArray(req.body.permissionIds)) {
    await prisma.rolePermission.deleteMany({ where: { roleId: id } });
    await prisma.rolePermission.createMany({ data: req.body.permissionIds.map((p) => ({ roleId: id, permissionId: Number(p) })) });
  }
  await audit(req, 'ROLE_UPDATE', { entityType: 'ROLE', entityId: id, before, after: { ...r, permissionIds: req.body.permissionIds } });
  res.json(r);
}));
router.delete('/roles/:id', requirePerm('roles', 'delete'), ah(async (req, res) => {
  const r = await prisma.role.findUnique({ where: { id: Number(req.params.id) }, include: { _count: { select: { users: true } } } });
  if (!r) throw notFound();
  if (r.isSystem) throw bad('System roles are used by workflows and cannot be deleted; deactivate instead');
  if (r._count.users) throw bad('Remove the role from all users first');
  await prisma.role.delete({ where: { id: r.id } });
  await audit(req, 'ROLE_DELETE', { entityType: 'ROLE', entityId: r.id, before: r });
  res.json({ ok: true });
}));

// ── masters (5.1.7) ──────────────────────────────────────────────────────────
// Active items are readable without login because public forms (manuscript upload) need them.
router.get('/masters/types', ah(async (_req, res) => {
  res.json(await prisma.masterType.findMany({ include: { parentType: { select: { code: true, name: true } }, _count: { select: { items: true } } }, orderBy: { name: 'asc' } }));
}));
router.get('/masters/:type/items', ah(async (req, res) => {
  const type = await prisma.masterType.findUnique({ where: { code: req.params.type } });
  if (!type) throw notFound('Unknown master');
  const all = req.query.all === 'true' && req.user && (req.activeRole === 'SYSTEM_ADMIN' || req.permissions?.has('masters:read'));
  const items = await prisma.masterItem.findMany({
    where: { typeId: type.id, ...(all ? {} : { active: true, archived: false }), ...(req.query.parentId ? { parentId: Number(req.query.parentId) } : {}) },
    orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    include: { parent: { select: { id: true, label: true } } },
  });
  res.json(items);
}));
router.post('/masters/types', requirePerm('masters', 'create'), ah(async (req, res) => {
  const code = String(req.body.code || '').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const parent = req.body.parentTypeCode ? await prisma.masterType.findUnique({ where: { code: req.body.parentTypeCode } }) : null;
  const t = await prisma.masterType.create({ data: { code, name: req.body.name, description: req.body.description || null, parentTypeId: parent?.id ?? null } });
  await audit(req, 'MASTER_TYPE_CREATE', { entityType: 'MASTER_TYPE', entityId: t.id, after: t });
  res.status(201).json(t);
}));

async function validateParent(type, parentId) {
  // hierarchical masters: a child cannot exist without a valid parent of the parent type
  if (type.parentTypeId) {
    if (!parentId) throw bad('A parent value is required for this master');
    const parent = await prisma.masterItem.findUnique({ where: { id: Number(parentId) } });
    if (!parent || parent.typeId !== type.parentTypeId || parent.archived) throw bad('Invalid parent value');
  } else if (parentId) throw bad('This master does not have a parent');
}

router.post('/masters/:type/items', requirePerm('masters', 'create'), ah(async (req, res) => {
  const type = await prisma.masterType.findUnique({ where: { code: req.params.type } });
  if (!type) throw notFound();
  await validateParent(type, req.body.parentId);
  const label = String(req.body.label || '').trim();
  if (!label) throw bad('Label is required');
  const code = String(req.body.code || label).toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 60);
  const item = await prisma.masterItem.create({ data: { typeId: type.id, code, label, parentId: req.body.parentId ? Number(req.body.parentId) : null, sortOrder: Number(req.body.sortOrder) || 0, meta: req.body.meta ?? undefined } });
  await audit(req, 'MASTER_ITEM_CREATE', { entityType: `MASTER:${type.code}`, entityId: item.id, after: item });
  res.status(201).json(item);
}));
router.put('/masters/items/:id', requirePerm('masters', 'update'), ah(async (req, res) => {
  const before = await prisma.masterItem.findUnique({ where: { id: Number(req.params.id) }, include: { type: true } });
  if (!before) throw notFound();
  if (req.body.parentId !== undefined) await validateParent(before.type, req.body.parentId);
  const item = await prisma.masterItem.update({
    where: { id: before.id },
    data: { label: req.body.label, sortOrder: req.body.sortOrder != null ? Number(req.body.sortOrder) : undefined, active: req.body.active, archived: req.body.archived, meta: req.body.meta, parentId: req.body.parentId !== undefined ? (req.body.parentId ? Number(req.body.parentId) : null) : undefined },
  });
  if (req.body.active === false || req.body.archived === true) {
    // deactivating a parent deactivates its children
    await prisma.masterItem.updateMany({ where: { parentId: item.id }, data: { active: false } });
  }
  await audit(req, 'MASTER_ITEM_UPDATE', { entityType: `MASTER:${before.type.code}`, entityId: item.id, before, after: item });
  res.json(item);
}));

// ── TAT settings, holidays, system settings ──────────────────────────────────
router.get('/tat', requireAuth, ah(async (_req, res) => res.json(await prisma.tatSetting.findMany({ orderBy: [{ module: 'asc' }, { key: 'asc' }] }))));
router.put('/tat/:id', requirePerm('settings', 'update'), ah(async (req, res) => {
  const before = await prisma.tatSetting.findUnique({ where: { id: Number(req.params.id) } });
  const days = Number(req.body.workingDays);
  if (!(days > 0)) throw bad('Working days must be greater than 0');
  const t = await prisma.tatSetting.update({ where: { id: before.id }, data: { workingDays: days, reminderDaysBefore: Number(req.body.reminderDaysBefore ?? before.reminderDaysBefore), lockOnExpiry: !!req.body.lockOnExpiry, escalateToRole: req.body.escalateToRole || null, active: req.body.active ?? before.active, description: req.body.description ?? before.description } });
  await audit(req, 'TAT_UPDATE', { entityType: 'TAT', entityId: t.id, before, after: t });
  res.json(t);
}));
router.post('/tat', requirePerm('settings', 'update'), ah(async (req, res) => {
  const t = await prisma.tatSetting.create({ data: { key: String(req.body.key).toUpperCase(), module: req.body.module, stage: req.body.stage, description: req.body.description, workingDays: Number(req.body.workingDays), reminderDaysBefore: Number(req.body.reminderDaysBefore || 1), lockOnExpiry: !!req.body.lockOnExpiry, escalateToRole: req.body.escalateToRole || null } });
  await audit(req, 'TAT_CREATE', { entityType: 'TAT', entityId: t.id, after: t });
  res.status(201).json(t);
}));

router.get('/holidays', requireAuth, ah(async (_req, res) => res.json(await prisma.holiday.findMany({ orderBy: { date: 'asc' } }))));
router.post('/holidays', requirePerm('settings', 'update'), ah(async (req, res) => {
  const h = await prisma.holiday.create({ data: { date: new Date(req.body.date), name: req.body.name } });
  invalidateCalendar();
  await audit(req, 'HOLIDAY_CREATE', { entityType: 'HOLIDAY', entityId: h.id, after: h });
  res.status(201).json(h);
}));
router.delete('/holidays/:id', requirePerm('settings', 'update'), ah(async (req, res) => {
  const h = await prisma.holiday.delete({ where: { id: Number(req.params.id) } });
  invalidateCalendar();
  await audit(req, 'HOLIDAY_DELETE', { entityType: 'HOLIDAY', entityId: h.id, before: h });
  res.json({ ok: true });
}));

const PUBLIC_SETTINGS = ['manuscriptSubmissionWindow', 'journalName', 'abstractTitleMaxLength'];
router.get('/settings', ah(async (req, res) => {
  const rows = await prisma.systemSetting.findMany();
  const isAdmin = req.activeRole === 'SYSTEM_ADMIN';
  res.json(Object.fromEntries(rows.filter((r) => isAdmin || PUBLIC_SETTINGS.includes(r.key) || r.key === 'weeklyOffDays').map((r) => [r.key, r.value])));
}));
router.put('/settings/:key', requirePerm('settings', 'update'), ah(async (req, res) => {
  const before = await prisma.systemSetting.findUnique({ where: { key: req.params.key } });
  const s = await prisma.systemSetting.upsert({ where: { key: req.params.key }, update: { value: req.body.value }, create: { key: req.params.key, value: req.body.value } });
  if (req.params.key === 'weeklyOffDays') invalidateCalendar();
  await audit(req, 'SETTING_UPDATE', { entityType: 'SETTING', entityId: s.key, before: before?.value, after: s.value });
  res.json(s);
}));

// ── site configuration: public-portal branding, texts and images (one key per field, `site.*`) ──
const siteImgUpload = uploader({ kinds: ['image'], maxMb: 5 });
const SITE_KEY = /^site\.[A-Za-z0-9_]{1,60}$/;
// ---- Email (SMTP) test: system admins only, and only to approved recipients ----
router.get('/email/verify', requirePerm('settings', 'read'), ah(async (_req, res) => {
  const { verifyMail } = require('../lib/mailer');
  res.json(await verifyMail());
}));
router.post('/email/test', requirePerm('settings', 'update'), ah(async (req, res) => {
  const { sendMail, verifyMail } = require('../lib/mailer');
  const config = require('../lib/config');
  const allowed = [req.user.email, config.smtp.user].filter(Boolean).map((e) => e.toLowerCase());
  const to = String(req.body?.email || req.user.email || '').trim().toLowerCase();
  if (!allowed.includes(to)) return res.status(400).json({ success: false, message: 'Test emails can only go to your own account email or the SMTP mailbox.' });
  const check = await verifyMail();
  if (!check.ok) return res.status(502).json({ success: false, message: `SMTP connection failed: ${check.message}` });
  try {
    const info = await sendMail({ to, subject: 'BJAS SMTP test', text: 'SMTP configuration is working. This test was sent from the BJAS system admin.' });
    await audit(req, 'EMAIL_TEST', { entityType: 'SYSTEM', after: { to } });
    res.json({ success: true, message: `Test email sent to ${to}`, messageId: info.messageId });
  } catch (e) {
    console.error('SMTP Error:', e.message);
    res.status(502).json({ success: false, message: `Failed to send test email: ${e.message}` });
  }
}));

router.get('/site-config', requirePerm('settings', 'read'), ah(async (_req, res) => {
  const rows = await prisma.systemSetting.findMany({ where: { key: { startsWith: 'site.' } } });
  res.json(Object.fromEntries(rows.map((r) => [r.key.slice(5), r.value])));
}));
// body: { values: { heroTitle: '…', bookCoverImage: null, … } } – null/'' resets a field to its default
router.put('/site-config', requirePerm('settings', 'update'), ah(async (req, res) => {
  const values = req.body?.values;
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw bad('values must be an object');
  const entries = Object.entries(values).map(([k, v]) => [`site.${k}`, v]);
  for (const [key, v] of entries) {
    if (!SITE_KEY.test(key)) throw bad(`Invalid field: ${key.slice(5)}`);
    if (v !== null && typeof v !== 'string') throw bad(`${key.slice(5)} must be text`);
    if (typeof v === 'string' && v.length > 4000) throw bad(`${key.slice(5)} is too long`);
  }
  const before = await prisma.systemSetting.findMany({ where: { key: { in: entries.map(([k]) => k) } } });
  await prisma.$transaction(entries.map(([key, v]) => (v === null || v.trim() === ''
    ? prisma.systemSetting.deleteMany({ where: { key } })
    : prisma.systemSetting.upsert({ where: { key }, update: { value: v }, create: { key, value: v } }))));
  await audit(req, 'SITE_CONFIG_UPDATE', { entityType: 'SETTING', entityId: 'site', before: Object.fromEntries(before.map((r) => [r.key, r.value])), after: Object.fromEntries(entries) });
  res.json({ ok: true });
}));
router.post('/site-config/image', requirePerm('settings', 'update'), siteImgUpload.single('image'), ah(async (req, res) => {
  if (!req.file) throw bad('No image');
  res.json({ file: path.basename(req.file.path) });
}));

// ── workflow configuration (General BR-5 / generic workflow engine) ──────────
router.get('/workflows', requirePerm('workflows', 'read'), ah(async (_req, res) => {
  const defs = await prisma.workflowDefinition.findMany({ include: { states: { orderBy: { sortOrder: 'asc' } }, transitions: { orderBy: [{ fromState: 'asc' }, { sortOrder: 'asc' }] } } });
  res.json({ definitions: defs, registry: engine.registry() });
}));
router.put('/workflows/states/:id', requirePerm('workflows', 'update'), ah(async (req, res) => {
  const before = await prisma.workflowState.findUnique({ where: { id: Number(req.params.id) } });
  const s = await prisma.workflowState.update({ where: { id: before.id }, data: { label: req.body.label, publicLabel: req.body.publicLabel, assigneeRole: req.body.assigneeRole || null, tatKey: req.body.tatKey || null } });
  engine.invalidateDefinitions();
  await audit(req, 'WORKFLOW_STATE_UPDATE', { entityType: 'WORKFLOW_STATE', entityId: s.id, before, after: s });
  res.json(s);
}));
function validTransition(b, registry) {
  const unknownGuards = (b.guards || []).filter((g) => !registry.guards.includes(g));
  const unknownEffects = (b.effects || []).filter((g) => !registry.effects.includes(g));
  if (unknownGuards.length || unknownEffects.length) throw bad(`Unknown guard/effect: ${[...unknownGuards, ...unknownEffects].join(', ')}`);
  if (!b.allowedRoles?.length) throw bad('At least one allowed role is required');
}
router.put('/workflows/transitions/:id', requirePerm('workflows', 'update'), ah(async (req, res) => {
  const before = await prisma.workflowTransition.findUnique({ where: { id: Number(req.params.id) } });
  const b = { ...before, ...req.body };
  validTransition(b, engine.registry());
  const t = await prisma.workflowTransition.update({ where: { id: before.id }, data: { label: b.label, toState: b.toState, allowedRoles: b.allowedRoles, guards: b.guards, effects: b.effects, requiresRemarks: !!b.requiresRemarks, notifyTargets: b.notifyTargets, active: !!b.active, sortOrder: Number(b.sortOrder) || 0 } });
  engine.invalidateDefinitions();
  await audit(req, 'WORKFLOW_TRANSITION_UPDATE', { entityType: 'WORKFLOW_TRANSITION', entityId: t.id, before, after: t });
  res.json(t);
}));
router.post('/workflows/:workflowId/transitions', requirePerm('workflows', 'update'), ah(async (req, res) => {
  validTransition(req.body, engine.registry());
  const b = req.body;
  const t = await prisma.workflowTransition.create({ data: { workflowId: Number(req.params.workflowId), fromState: b.fromState, toState: b.toState, action: String(b.action).toUpperCase(), label: b.label, allowedRoles: b.allowedRoles, guards: b.guards || [], effects: b.effects || [], requiresRemarks: !!b.requiresRemarks, notifyTargets: b.notifyTargets || [] } });
  engine.invalidateDefinitions();
  await audit(req, 'WORKFLOW_TRANSITION_CREATE', { entityType: 'WORKFLOW_TRANSITION', entityId: t.id, after: t });
  res.status(201).json(t);
}));

// ── endorsement letter templates (versioned; old letters keep their snapshot) ─
const imgUpload = uploader({ kinds: ['image'], maxMb: 5 });
const tplFields = imgUpload.fields(['borderImage', 'leftLogo', 'rightLogo', 'signatureSeal', 'signature'].map((name) => ({ name, maxCount: 1 })));
router.get('/endorsement-templates', requirePerm('settings', 'read'), ah(async (_req, res) => res.json(await prisma.endorsementTemplate.findMany({ orderBy: { version: 'desc' } }))));
router.post('/endorsement-templates', requirePerm('settings', 'update'), tplFields, ah(async (req, res) => {
  const prev = await prisma.endorsementTemplate.findFirst({ orderBy: { version: 'desc' } });
  const b = req.body;
  const file = (k) => (req.files?.[k]?.[0] ? path.basename(req.files[k][0].path) : prev?.[k] ?? null);
  await prisma.endorsementTemplate.updateMany({ data: { isActive: false } });
  const t = await prisma.endorsementTemplate.create({
    data: { version: (prev?.version || 0) + 1, paperSize: b.paperSize || 'A4', paperOrientation: b.paperOrientation || 'portrait', title: b.title, declarationStatement: b.declarationStatement, signatoryName: b.signatoryName, signatoryDesignation: b.signatoryDesignation || null, borderImage: file('borderImage'), leftLogo: file('leftLogo'), rightLogo: file('rightLogo'), signatureSeal: file('signatureSeal'), signature: file('signature') },
  });
  await audit(req, 'ENDORSEMENT_TEMPLATE_CREATE', { entityType: 'ENDORSEMENT_TEMPLATE', entityId: t.id, after: t });
  res.status(201).json(t);
}));

// ── CMS pages & announcements (web manager) ──────────────────────────────────
router.get('/cms/pages', requirePerm('cms', 'read'), ah(async (_req, res) => res.json(await prisma.cmsPage.findMany({ orderBy: { sortOrder: 'asc' } }))));
router.put('/cms/pages/:slug', requirePerm('cms', 'update'), ah(async (req, res) => {
  const before = await prisma.cmsPage.findUnique({ where: { slug: req.params.slug } });
  const p = await prisma.cmsPage.upsert({ where: { slug: req.params.slug }, update: { title: req.body.title, content: req.body.content, published: req.body.published ?? true, sortOrder: Number(req.body.sortOrder) || 0, updatedById: req.user.id }, create: { slug: req.params.slug, title: req.body.title, content: req.body.content || '', sortOrder: Number(req.body.sortOrder) || 0, updatedById: req.user.id } });
  await audit(req, 'CMS_PAGE_UPDATE', { entityType: 'CMS_PAGE', entityId: p.slug, before, after: p });
  res.json(p);
}));
router.get('/cms/announcements', requirePerm('cms', 'read'), ah(async (_req, res) => res.json(await prisma.announcement.findMany({ orderBy: { publishFrom: 'desc' } }))));
router.post('/cms/announcements', requirePerm('cms', 'create'), ah(async (req, res) => {
  const b = req.body;
  const a = await prisma.announcement.create({ data: { type: b.type || 'GENERAL', title: b.title, body: b.body, publishFrom: b.publishFrom ? new Date(b.publishFrom) : new Date(), publishTo: b.publishTo ? new Date(b.publishTo) : null, published: b.published ?? true, createdById: req.user.id } });
  await audit(req, 'ANNOUNCEMENT_CREATE', { entityType: 'ANNOUNCEMENT', entityId: a.id, after: a });
  res.status(201).json(a);
}));
router.put('/cms/announcements/:id', requirePerm('cms', 'update'), ah(async (req, res) => {
  const b = req.body;
  const a = await prisma.announcement.update({ where: { id: Number(req.params.id) }, data: { type: b.type, title: b.title, body: b.body, publishFrom: b.publishFrom ? new Date(b.publishFrom) : undefined, publishTo: b.publishTo ? new Date(b.publishTo) : null, published: b.published } });
  await audit(req, 'ANNOUNCEMENT_UPDATE', { entityType: 'ANNOUNCEMENT', entityId: a.id, after: a });
  res.json(a);
}));
router.delete('/cms/announcements/:id', requirePerm('cms', 'delete'), ah(async (req, res) => {
  await prisma.announcement.delete({ where: { id: Number(req.params.id) } });
  await audit(req, 'ANNOUNCEMENT_DELETE', { entityType: 'ANNOUNCEMENT', entityId: req.params.id });
  res.json({ ok: true });
}));
// ── editorial team (public "Editorial Team" page) ─────────────────────────────
const EM_CATEGORIES = ['EDITOR_IN_CHIEF', 'EDITORIAL_BOARD', 'ADVISORY_BOARD'];
const emText = (v, max = 300) => (v == null || String(v).trim() === '' ? null : String(v).trim().slice(0, max));
function emData(b) {
  const name = emText(b.name, 200);
  if (!name) throw bad('Name is required');
  if (!EM_CATEGORIES.includes(b.category)) throw bad('Invalid category');
  return {
    name, category: b.category, position: emText(b.position, 120), designation: emText(b.designation), affiliation: emText(b.affiliation),
    country: emText(b.country, 100), email: emText(b.email, 200), bio: emText(b.bio, 2000), image: emText(b.image, 200),
    sortOrder: Number.isFinite(Number(b.sortOrder)) ? Math.trunc(Number(b.sortOrder)) : 0, active: b.active !== false,
  };
}
router.get('/cms/editorial-members', requirePerm('cms', 'read'), ah(async (_req, res) => res.json(await prisma.editorialMember.findMany({ orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }] }))));
router.post('/cms/editorial-members', requirePerm('cms', 'create'), ah(async (req, res) => {
  const m = await prisma.editorialMember.create({ data: emData(req.body || {}) });
  await audit(req, 'EDITORIAL_MEMBER_CREATE', { entityType: 'EDITORIAL_MEMBER', entityId: m.id, after: m });
  res.json(m);
}));
router.put('/cms/editorial-members/:id', requirePerm('cms', 'update'), ah(async (req, res) => {
  const before = await prisma.editorialMember.findUnique({ where: { id: Number(req.params.id) } });
  if (!before) throw notFound();
  const m = await prisma.editorialMember.update({ where: { id: before.id }, data: emData(req.body || {}) });
  await audit(req, 'EDITORIAL_MEMBER_UPDATE', { entityType: 'EDITORIAL_MEMBER', entityId: m.id, before, after: m });
  res.json(m);
}));
router.delete('/cms/editorial-members/:id', requirePerm('cms', 'delete'), ah(async (req, res) => {
  const before = await prisma.editorialMember.findUnique({ where: { id: Number(req.params.id) } });
  if (!before) throw notFound();
  await prisma.editorialMember.delete({ where: { id: before.id } });
  await audit(req, 'EDITORIAL_MEMBER_DELETE', { entityType: 'EDITORIAL_MEMBER', entityId: before.id, before });
  res.json({ ok: true });
}));
// body: { order: [id, id, …] } – sets sortOrder within the list given
router.put('/cms/editorial-members-order', requirePerm('cms', 'update'), ah(async (req, res) => {
  const ids = Array.isArray(req.body?.order) ? req.body.order.map(Number).filter(Number.isInteger) : [];
  await prisma.$transaction(ids.map((id, i) => prisma.editorialMember.update({ where: { id }, data: { sortOrder: i } })));
  res.json({ ok: true });
}));
// copy users holding the EIC / Editorial Board role who are not yet listed
router.post('/cms/editorial-members/import', requirePerm('cms', 'create'), ah(async (req, res) => {
  const [users, existing] = await Promise.all([
    prisma.user.findMany({ where: { active: true, roles: { some: { role: { code: { in: ['EIC', 'EDITORIAL_BOARD'] } } } } }, include: { roles: { include: { role: true } } }, orderBy: { name: 'asc' } }),
    prisma.editorialMember.findMany({ select: { userId: true, email: true } }),
  ]);
  const known = new Set(existing.flatMap((e) => [e.userId && `u${e.userId}`, e.email && e.email.toLowerCase()]).filter(Boolean));
  const fresh = users.filter((u) => !known.has(`u${u.id}`) && !known.has(u.email.toLowerCase()));
  for (const [i, u] of fresh.entries()) {
    await prisma.editorialMember.create({ data: {
      name: u.name, category: u.roles.some((r) => r.role.code === 'EIC') ? 'EDITOR_IN_CHIEF' : 'EDITORIAL_BOARD',
      designation: u.designation, affiliation: u.affiliation || u.agency, country: u.country, email: u.email,
      image: u.isPublicProfile ? u.image : null, userId: u.id, sortOrder: 100 + i,
    } });
  }
  await audit(req, 'EDITORIAL_MEMBER_IMPORT', { entityType: 'EDITORIAL_MEMBER', after: { imported: fresh.length } });
  res.json({ imported: fresh.length });
}));

router.post('/cms/images', requirePerm('cms', 'update'), imgUpload.single('image'), ah(async (req, res) => {
  if (!req.file) throw bad('No image');
  res.json({ url: `/api/public/uploads/${path.basename(req.file.path)}` });
}));

// ── audit trail ──────────────────────────────────────────────────────────────
router.get('/audit', requireRole('SYSTEM_ADMIN'), ah(async (req, res) => {
  const { q, entityType, entityId, userId, from, to, page = 1, pageSize = 50 } = req.query;
  const where = {
    ...(q ? { action: { contains: q, mode: 'insensitive' } } : {}),
    ...(entityType ? { entityType } : {}), ...(entityId ? { entityId: String(entityId) } : {}), ...(userId ? { userId: Number(userId) } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } } : {}),
  };
  const [total, rows] = await Promise.all([prisma.auditLog.count({ where }), prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: Number(pageSize) })]);
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId).filter(Boolean))] } }, select: { id: true, name: true } });
  res.json({ total, rows: rows.map((r) => ({ ...r, userName: users.find((u) => u.id === r.userId)?.name })) });
}));

// ── notifications (own) ──────────────────────────────────────────────────────
router.get('/notifications', requireAuth, ah(async (req, res) => {
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: Number(req.query.take) || 30 }),
    prisma.notification.count({ where: { userId: req.user.id, read: false } }),
  ]);
  res.json({ unread, rows: rows.map(({ emailError, ...n }) => n) });
}));
router.post('/notifications/read', requireAuth, ah(async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user.id, ...(req.body.ids ? { id: { in: req.body.ids.map(Number) } } : {}) }, data: { read: true } });
  res.json({ ok: true });
}));

module.exports = router;
