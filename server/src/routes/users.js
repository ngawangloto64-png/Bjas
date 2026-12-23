// User management, registration requests, profile (5.1.1, 5.1.2, 5.1.6)
const router = require('express').Router();
const crypto = require('crypto');
const path = require('path');
const bcrypt = require('bcryptjs');
const prisma = require('../lib/prisma');
const { ah, bad, forbidden, notFound } = require('../lib/errors');
const { audit } = require('../lib/audit');
const { notifyUser } = require('../lib/notify');
const { uploader } = require('../lib/upload');
const { requireAuth, requireRole, requirePerm } = require('../middleware/auth');
const { fetchCitizen } = require('../integrations/dcrc');
const { fetchEmployee } = require('../integrations/zest');

const userInclude = { roles: { include: { role: true } }, specialisations: { include: { category: true } } };
const out = (u) => { if (!u) return u; const { passwordHash, ...r } = u; return { ...r, roles: u.roles?.map((x) => x.role.code), specialisations: u.specialisations?.map((s) => ({ id: s.categoryId, label: s.category.label })) }; };

async function assertUnique({ email, cid }, excludeId) {
  const dup = await prisma.user.findFirst({ where: { id: excludeId ? { not: excludeId } : undefined, OR: [{ email }, ...(cid ? [{ cid }] : [])] } });
  return dup;
}

async function setRoles(userId, roleCodes = []) {
  const roles = await prisma.role.findMany({ where: { code: { in: roleCodes } } });
  await prisma.userRole.deleteMany({ where: { userId } });
  for (const r of roles) await prisma.userRole.create({ data: { userId, roleId: r.id } });
  return roles.map((r) => r.code);
}
async function setSpecialisations(userId, ids = []) {
  await prisma.userSpecialisation.deleteMany({ where: { userId } });
  for (const id of [...new Set(ids.map(Number))]) await prisma.userSpecialisation.create({ data: { userId, categoryId: id } });
}

// opts.allowManual: an admin may enter the name by hand when DCRC cannot confirm the CID
// opts.trustNdi: registration requests already verified through Bhutan NDI keep that identity
async function buildIdentity(b, opts = {}) {
  if (b.isBhutanese) {
    if (!/^\d{11}$/.test(String(b.cid || ''))) throw bad('Enter a valid 11-digit CID');
    if (opts.trustNdi && b.identitySource === 'NDI' && b.name) {
      const emp = await fetchEmployee(String(b.cid)).catch(() => null);
      return {
        isBhutanese: true, cid: String(b.cid), name: String(b.name), country: 'Bhutan',
        agency: emp?.agency || b.agency || null, division: emp?.division || b.division || null, designation: emp?.designation || b.designation || null,
        academicQualification: emp?.academicQualification || b.academicQualification || null, eid: emp?.eid || null,
        identitySource: 'NDI', lockedFields: ['cid', 'name', 'country', ...(emp ? ['agency', 'division', 'designation', 'academicQualification'] : [])],
      };
    }
    let citizen = null;
    let dcrcDown = false;
    try { citizen = await fetchCitizen(String(b.cid)); } catch (e) { dcrcDown = true; console.warn('DCRC lookup failed:', e.message); }
    if (!citizen) {
      if (!(opts.allowManual && b.manualIdentity === true)) {
        throw bad(dcrcDown
          ? 'DCRC is not reachable right now. Tick "Enter the name manually" to add this user without the DCRC check.'
          : opts.allowManual
            ? 'CID could not be validated with DCRC. Tick "Enter the name manually" to add this user without the DCRC check.'
            : 'CID could not be validated with DCRC');
      }
      const name = String(b.name || '').trim().replace(/\s+/g, ' ');
      if (name.length < 2 || name.length > 120) throw bad('Enter the full name as on the CID card');
      return {
        isBhutanese: true, cid: String(b.cid), name, country: 'Bhutan',
        agency: b.agency || null, division: b.division || null, designation: b.designation || null,
        academicQualification: b.academicQualification || null,
        identitySource: 'MANUAL', lockedFields: [],
      };
    }
    const emp = await fetchEmployee(String(b.cid)).catch(() => null);
    return {
      isBhutanese: true, cid: String(b.cid), name: citizen.name, country: 'Bhutan',
      agency: emp?.agency || b.agency || null, division: emp?.division || b.division || null, designation: emp?.designation || b.designation || null,
      academicQualification: emp?.academicQualification || b.academicQualification || null, eid: emp?.eid || null,
      identitySource: emp ? 'ZEST' : 'DCRC', lockedFields: ['cid', 'name', 'country', ...(emp ? ['agency', 'division', 'designation', 'academicQualification'] : [])],
    };
  }
  if (!b.firstName || !b.lastName || !b.country || !b.affiliation) throw bad('First name, last name, country and affiliation are required');
  return {
    isBhutanese: false, cid: null, firstName: b.firstName, middleName: b.middleName || null, lastName: b.lastName,
    name: [b.firstName, b.middleName, b.lastName].filter(Boolean).join(' '), country: b.country, affiliation: b.affiliation, identitySource: 'MANUAL', lockedFields: [],
  };
}

async function createUser(req, b, roleCodes, opts = {}) {
  const email = String(b.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Enter a valid email');
  if (!roleCodes?.length) throw bad('Assign at least one role');
  const identity = await buildIdentity(b, opts);
  if (await assertUnique({ email, cid: identity.cid })) throw bad('A user with these details cannot be created. Check the email/CID or search existing users.');
  if ((roleCodes.includes('REVIEWER') || roleCodes.includes('EDITORIAL_BOARD')) && !(b.specialisationIds || []).length) throw bad('Reviewers and Editorial Board Members need at least one area of specialisation');
  const tempPassword = crypto.randomBytes(9).toString('base64url');
  const user = await prisma.user.create({
    data: { ...identity, email, contactCountryCode: b.contactCountryCode || null, contactNumber: b.contactNumber || null, passwordHash: await bcrypt.hash(tempPassword, 12), mustChangePassword: true },
  });
  await setRoles(user.id, roleCodes);
  await setSpecialisations(user.id, b.specialisationIds || []);
  const roleRows = await prisma.role.findMany({ where: { code: { in: roleCodes } }, select: { code: true, name: true } });
  const roleNames = roleCodes.map((c) => roleRows.find((r) => r.code === c)?.name || c);
  const { welcomeEmail } = require('../lib/emailTemplates');
  // the temporary password goes only into the email, never into the stored notification
  await notifyUser(user, {
    title: 'Your BJAS account',
    body: `An account has been created for you on the Bhutan Journal of Animal Science system.\nRoles: ${roleNames.join(', ')}\nLogin email: ${email}\nYour temporary password was sent to this email address and must be changed at first login.`,
    link: '/login',
    mail: welcomeEmail({ name: user.name, email, roleNames, tempPassword, ndi: !!identity.isBhutanese }),
  });
  await audit(req, 'USER_CREATE', { entityType: 'USER', entityId: user.id, after: { email, roles: roleCodes, identitySource: identity.identitySource, ...(identity.isBhutanese && identity.identitySource === 'MANUAL' ? { dcrcVerified: false } : {}) } });
  return user;
}

// ── admin: users ─────────────────────────────────────────────────────────────
router.get('/', requirePerm('users', 'read'), ah(async (req, res) => {
  const { q, role, active, page = 1, pageSize = 25 } = req.query;
  const where = {
    ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }, { cid: { contains: q } }] } : {}),
    ...(role ? { roles: { some: { role: { code: role } } } } : {}),
    ...(active ? { active: active === 'true' } : {}),
  };
  const [total, rows] = await Promise.all([prisma.user.count({ where }), prisma.user.findMany({ where, include: userInclude, orderBy: { name: 'asc' }, skip: (page - 1) * pageSize, take: Number(pageSize) })]);
  res.json({ total, rows: rows.map(out) });
}));

// assignment pools (reviewers by specialisation, editors, copy editors, publishers, committee pools)
router.get('/pool', requireAuth, ah(async (req, res) => {
  const allowed = ['EIC', 'EDITORIAL_BOARD', 'MEMBER_SECRETARY', 'LRAC_MEMBER_SECRETARY', 'ABSTRACT_MANAGER', 'SYSTEM_ADMIN', 'COMMITTEE_MEMBER'];
  if (!allowed.includes(req.activeRole)) throw forbidden();
  const role = String(req.query.role || 'REVIEWER');
  const categoryIds = String(req.query.categoryIds || '').split(',').filter(Boolean).map(Number);
  const rows = await prisma.user.findMany({
    where: { active: true, roles: { some: { role: { code: role } } }, ...(categoryIds.length && req.query.strict === 'true' ? { specialisations: { some: { categoryId: { in: categoryIds } } } } : {}) },
    include: { specialisations: { include: { category: true } } }, orderBy: { name: 'asc' },
  });
  const workload = role === 'REVIEWER' ? await prisma.reviewAssignment.groupBy({ by: ['reviewerId'], where: { status: 'ASSIGNED' }, _count: true }) : [];
  res.json(rows.map((u) => ({
    id: u.id, name: u.name, email: u.email, agency: u.agency || u.affiliation, designation: u.designation,
    specialisations: u.specialisations.map((s) => ({ id: s.categoryId, label: s.category.label })),
    matches: u.specialisations.some((s) => categoryIds.includes(s.categoryId)),
    pendingReviews: workload.find((w) => w.reviewerId === u.id)?._count || 0,
  })).sort((a, b) => Number(b.matches) - Number(a.matches)));
}));

router.post('/', requirePerm('users', 'create'), ah(async (req, res) => {
  const user = await createUser(req, req.body, req.body.roles, { allowManual: true });
  res.status(201).json(out(await prisma.user.findUnique({ where: { id: user.id }, include: userInclude })));
}));

router.get('/:id(\\d+)', requirePerm('users', 'read'), ah(async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: Number(req.params.id) }, include: userInclude });
  if (!u) throw notFound();
  res.json(out(u));
}));

router.put('/:id(\\d+)', requirePerm('users', 'update'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const before = await prisma.user.findUnique({ where: { id }, include: userInclude });
  if (!before) throw notFound();
  const b = req.body;
  const email = b.email ? String(b.email).trim().toLowerCase() : before.email;
  if (await assertUnique({ email, cid: before.cid }, id)) throw bad('Another account already uses this email');
  const editable = ['firstName', 'middleName', 'lastName', 'affiliation', 'agency', 'division', 'designation', 'country', 'contactCountryCode', 'contactNumber', 'highestQualification', 'qualification', 'orcid'].filter((f) => !before.lockedFields.includes(f));
  const data = { email };
  for (const f of editable) if (b[f] !== undefined) data[f] = b[f];
  if (!before.isBhutanese && (b.firstName || b.lastName)) data.name = [b.firstName ?? before.firstName, b.middleName ?? before.middleName, b.lastName ?? before.lastName].filter(Boolean).join(' ');
  if (b.active !== undefined) data.active = !!b.active;
  await prisma.user.update({ where: { id }, data });
  if (b.roles) {
    if ((b.roles.includes('REVIEWER') || b.roles.includes('EDITORIAL_BOARD')) && !(b.specialisationIds ?? before.specialisations.map((s) => s.categoryId)).length) throw bad('Reviewers and Editorial Board Members need at least one area of specialisation');
    await setRoles(id, b.roles);
  }
  if (b.specialisationIds) await setSpecialisations(id, b.specialisationIds);
  const after = await prisma.user.findUnique({ where: { id }, include: userInclude });
  await audit(req, 'USER_UPDATE', { entityType: 'USER', entityId: id, before: out(before), after: out(after) });
  res.json(out(after));
}));

// deactivation retains all history (no hard delete for users with records)
router.post('/:id(\\d+)/status', requirePerm('users', 'update'), ah(async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) throw bad('You cannot change your own status');
  const u = await prisma.user.update({ where: { id }, data: { active: !!req.body.active } });
  await audit(req, req.body.active ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', { entityType: 'USER', entityId: id });
  res.json(out(u));
}));

router.delete('/:id(\\d+)', requirePerm('users', 'delete'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const refs = await Promise.all([prisma.manuscript.count({ where: { submitterId: id } }), prisma.reviewAssignment.count({ where: { reviewerId: id } }), prisma.proposal.count({ where: { submitterId: id } }), prisma.abstract.count({ where: { submitterId: id } }), prisma.workflowHistory.count({ where: { actorId: id } })]);
  if (refs.some(Boolean)) throw bad('This user has historical records and can only be deactivated');
  await prisma.user.delete({ where: { id } });
  await audit(req, 'USER_DELETE', { entityType: 'USER', entityId: id });
  res.json({ ok: true });
}));

router.post('/:id(\\d+)/reset-password', requirePerm('users', 'update'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const temp = crypto.randomBytes(9).toString('base64url');
  const u = await prisma.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(temp, 12), mustChangePassword: true, failedLogins: 0, lockedUntil: null } });
  await notifyUser(u, { title: 'Password reset by administrator', body: `Your temporary password is ${temp}. You must change it at next login.`, link: '/login' });
  await audit(req, 'USER_PASSWORD_RESET_BY_ADMIN', { entityType: 'USER', entityId: id });
  res.json({ ok: true });
}));

// ── registration requests (EIC verifies reviewers/authors – 5.1.1 BR #2) ─────
router.get('/registration-requests', requireRole('EIC', 'SYSTEM_ADMIN'), ah(async (req, res) => {
  res.json(await prisma.registrationRequest.findMany({ where: req.query.status ? { status: req.query.status } : {}, orderBy: { createdAt: 'desc' } }));
}));

router.post('/registration-requests/:id/decide', requireRole('EIC', 'SYSTEM_ADMIN'), ah(async (req, res) => {
  const r = await prisma.registrationRequest.findUnique({ where: { id: Number(req.params.id) } });
  if (!r || r.status !== 'PENDING') throw bad('Request already processed');
  const approve = !!req.body.approve;
  if (approve) {
    const d = r.data;
    const user = await createUser(req, { ...d, specialisationIds: req.body.specialisationIds || d.specialisationIds }, [r.requestedRole], { trustNdi: true });
    await prisma.registrationRequest.update({ where: { id: r.id }, data: { status: 'APPROVED', decidedById: req.user.id, decidedAt: new Date(), remarks: req.body.remarks } });
    return res.json({ ok: true, userId: user.id });
  }
  await prisma.registrationRequest.update({ where: { id: r.id }, data: { status: 'REJECTED', decidedById: req.user.id, decidedAt: new Date(), remarks: req.body.remarks } });
  const { notifyEmail } = require('../lib/notify');
  await notifyEmail(r.email, { title: 'Registration request', body: `Your BJAS registration request could not be approved.${req.body.remarks ? `\nRemarks: ${req.body.remarks}` : ''}` });
  await audit(req, 'REGISTRATION_REJECTED', { entityType: 'REGISTRATION', entityId: r.id });
  res.json({ ok: true });
}));

// ── own profile (5.1.2) ──────────────────────────────────────────────────────
router.get('/me/profile', requireAuth, ah(async (req, res) => {
  res.json(out(await prisma.user.findUnique({ where: { id: req.user.id }, include: userInclude })));
}));

router.put('/me/profile', requireAuth, ah(async (req, res) => {
  const before = await prisma.user.findUnique({ where: { id: req.user.id } });
  const fields = ['highestQualification', 'qualification', 'orcid', 'isPublicProfile', 'affiliation', 'country', 'agency', 'division', 'designation', 'academicQualification', 'contactCountryCode', 'contactNumber', 'alternativeEmail', 'firstName', 'middleName', 'lastName'];
  const data = {};
  for (const f of fields) if (req.body[f] !== undefined && !before.lockedFields.includes(f)) data[f] = req.body[f];
  if (data.orcid && !/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(data.orcid)) throw bad('ORCID iD must be in the format 0000-0000-0000-0000');
  if (data.isPublicProfile !== undefined) data.isPublicProfile = !!data.isPublicProfile;
  if (!before.isBhutanese && (data.firstName || data.lastName)) data.name = [data.firstName ?? before.firstName, data.middleName ?? before.middleName, data.lastName ?? before.lastName].filter(Boolean).join(' ');
  const after = await prisma.user.update({ where: { id: req.user.id }, data });
  const changed = Object.keys(data).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  await audit(req, 'PROFILE_UPDATE', { entityType: 'USER', entityId: req.user.id, before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, after[k]])) });
  res.json(out(await prisma.user.findUnique({ where: { id: req.user.id }, include: userInclude })));
}));

router.post('/me/profile/image', requireAuth, uploader({ kinds: ['image'], maxMb: 3 }).single('image'), ah(async (req, res) => {
  if (!req.file) throw bad('No image uploaded');
  await prisma.user.update({ where: { id: req.user.id }, data: { image: path.basename(req.file.path) } });
  await audit(req, 'PROFILE_IMAGE_UPDATE', { entityType: 'USER', entityId: req.user.id });
  res.json({ image: path.basename(req.file.path) });
}));

module.exports = router;
