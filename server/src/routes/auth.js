const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const prisma = require('../lib/prisma');
const config = require('../lib/config');
const { ah, bad, HttpError } = require('../lib/errors');
const { audit } = require('../lib/audit');
const { notifyEmail, notifyUser } = require('../lib/notify');
const { requireAuth } = require('../middleware/auth');
const ndi = require('../integrations/ndi');
const { fetchCitizen } = require('../integrations/dcrc');
const { fetchEmployee } = require('../integrations/zest');

const strict = rateLimit({ windowMs: 15 * 60_000, limit: Number(process.env.AUTH_RATE_LIMIT || 30), standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts – try again later' } });

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;
const SAME_PASSWORD = 'Your new password cannot be the same as your current password. Choose a different one.';
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

function signAccess(user) { return jwt.sign({ sub: user.id, typ: 'access' }, config.jwtSecret, { expiresIn: config.jwtExpiresIn }); }
function signGuest(payload) { return jwt.sign({ ...payload, typ: 'guest' }, config.jwtSecret, { expiresIn: '6h' }); }

async function issueOtp({ email, userId = null, purpose, name }) {
  const code = String(crypto.randomInt(100000, 1000000));
  await prisma.otp.updateMany({ where: { email, purpose, usedAt: null }, data: { usedAt: new Date() } });
  await prisma.otp.create({ data: { email, userId, purpose, codeHash: await bcrypt.hash(code, 10), expiresAt: new Date(Date.now() + 10 * 60_000) } });
  const what = { LOGIN: 'sign-in', RESET: 'password reset', GUEST_SUBMISSION: 'email verification' }[purpose];
  // the code itself goes only into the email, never into the stored notification
  await notifyEmail(email, {
    title: `Your ${what} code`,
    body: `A BJAS ${what} code was sent to this email address. It expires in 10 minutes.`,
    mail: require('../lib/emailTemplates').otpEmail({ purpose, code, name, minutes: 10 }),
  });
  return config.devEchoOtp ? { devOtp: code } : {};
}

// consume: false checks the code but leaves it usable, so the caller can run further checks first
async function verifyOtp({ email, purpose, code, consume = true }) {
  const otp = await prisma.otp.findFirst({ where: { email, purpose, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { id: 'desc' } });
  if (!otp) throw bad('The code is invalid or has expired');
  if (otp.attempts >= 5) { await prisma.otp.update({ where: { id: otp.id }, data: { usedAt: new Date() } }); throw bad('Too many incorrect attempts – request a new code'); }
  const ok = await bcrypt.compare(String(code || ''), otp.codeHash);
  if (!ok) { await prisma.otp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } }); throw bad('The code is invalid or has expired'); }
  if (consume) await prisma.otp.update({ where: { id: otp.id }, data: { usedAt: new Date() } });
  return otp;
}

async function sessionPayload(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } }, specialisations: { include: { category: true } } },
  });
  const roles = user.roles.filter((r) => r.role.active).map((r) => ({
    code: r.role.code, name: r.role.name,
    permissions: r.role.permissions.map((p) => `${p.permission.module}:${p.permission.action}`),
  }));
  const { passwordHash, ...safe } = user;
  return { user: { ...safe, roles: undefined }, roles };
}

async function completeLogin(req, user, method) {
  await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  await audit({ user, ip: req.ip }, 'LOGIN', { entityType: 'USER', entityId: user.id, meta: { method } });
  return { token: signAccess(user), ...(await sessionPayload(user.id)) };
}

// ── credential login (+ email OTP as second factor) ─────────────────────────
router.post('/login', strict, ah(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const generic = new HttpError(401, 'Invalid email or password');
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.passwordHash || !user.active) { await bcrypt.compare(password, '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva'); throw generic; }
  if (user.lockedUntil && user.lockedUntil > new Date()) throw new HttpError(423, 'Account temporarily locked due to repeated failed attempts. Try again later or reset your password.');
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    const failed = user.failedLogins + 1;
    await prisma.user.update({ where: { id: user.id }, data: { failedLogins: failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null } });
    await audit({ user, ip: req.ip }, 'LOGIN_FAILED', { entityType: 'USER', entityId: user.id });
    throw generic;
  }
  if (config.mfaEnabled) {
    const extra = await issueOtp({ email, userId: user.id, purpose: 'LOGIN', name: user.name });
    return res.json({ mfaRequired: true, email, ...extra });
  }
  res.json(await completeLogin(req, user, 'PASSWORD'));
}));

router.post('/login/verify', strict, ah(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  await verifyOtp({ email, purpose: 'LOGIN', code: req.body.code });
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.active) throw new HttpError(401, 'Invalid session');
  res.json(await completeLogin(req, user, 'PASSWORD+OTP'));
}));

// ── Bhutan NDI ───────────────────────────────────────────────────────────────
router.post('/ndi/start', ah(async (req, res) => res.json(await ndi.createProofRequest({ purpose: req.body?.purpose === 'ekyc' ? 'ekyc' : 'login' }))));

router.post('/ndi/mock-fulfil', strict, ah(async (req, res) => {
  if (config.ndiMode !== 'mock') throw new HttpError(404, 'Not found');
  const p = await ndi.mockFulfil(req.body.threadId, String(req.body.cid || ''));
  if (!p) throw bad('Unknown or expired NDI request');
  res.json({ status: p.status });
}));

router.post('/ndi/webhook', ah(async (req, res) => {
  // live NDI verifier callback – attributes extracted from the verified presentation
  const { threadId, attributes } = req.body || {};
  if (threadId && attributes) ndi.receivePresentation(threadId, { cid: attributes['ID Number'], name: attributes['Full Name'] });
  res.json({ ok: true });
}));

router.get('/ndi/status/:threadId', ah(async (req, res) => {
  const p = await ndi.getStatus(req.params.threadId);
  if (!p) return res.json({ status: 'EXPIRED' });
  if (p.status !== 'VERIFIED') return res.json({ status: p.status, reason: p.reason });
  ndi.consume(req.params.threadId);
  const { cid, name } = p.attributes;
  const user = await prisma.user.findUnique({ where: { cid } });
  if (user && user.active) return res.json({ status: 'VERIFIED', ...(await completeLogin(req, user, 'NDI')) });
  // no account yet: return a short-lived verified-identity token (used for guest submission / registration)
  const employee = await fetchEmployee(cid).catch(() => null);
  res.json({ status: 'VERIFIED', noAccount: true, identity: { cid, name, country: 'Bhutan', ...(employee || {}) }, guestToken: signGuest({ ndi: { cid, name } }) });
}));

// ── guest (unauthenticated) email verification for manuscript upload ─────────
router.post('/otp/request', strict, ah(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Enter a valid email');
  res.json({ sent: true, ...(await issueOtp({ email, purpose: 'GUEST_SUBMISSION' })) });
}));

router.post('/otp/verify', strict, ah(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  await verifyOtp({ email, purpose: 'GUEST_SUBMISSION', code: req.body.code });
  let ndiClaim;
  if (req.body.ndiToken) { try { ndiClaim = jwt.verify(req.body.ndiToken, config.jwtSecret).ndi; } catch { /* ignore */ } }
  res.json({ guestToken: signGuest({ email, ndi: ndiClaim }) });
}));

// ── password reset (email + OTP) ─────────────────────────────────────────────
router.post('/forgot', strict, ah(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  let extra = {};
  if (user && user.active) extra = await issueOtp({ email, userId: user.id, purpose: 'RESET', name: user.name });
  res.json({ message: 'If the email is registered, a reset code has been sent.', ...extra });
}));

router.post('/reset', strict, ah(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const { code, newPassword } = req.body;
  if (!PASSWORD_RULE.test(newPassword || '')) throw bad('Password must be at least 8 characters and contain letters and numbers');
  // The code is checked first, so only someone holding a valid code learns anything about the password.
  const otp = await verifyOtp({ email, purpose: 'RESET', code, consume: false });
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw bad('Invalid request');
  if (user.passwordHash && (await bcrypt.compare(String(newPassword), user.passwordHash))) {
    // counts as an attempt (max 5) but keeps the code valid, so the user can simply choose another password
    await prisma.otp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    throw bad(SAME_PASSWORD);
  }
  await prisma.otp.update({ where: { id: otp.id }, data: { usedAt: new Date() } });
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 12), mustChangePassword: false, failedLogins: 0, lockedUntil: null } });
  await audit({ user, ip: req.ip }, 'PASSWORD_RESET', { entityType: 'USER', entityId: user.id });
  await notifyUser(user, { title: 'Password changed', body: 'Your BJAS password was reset. If this was not you, contact the system administrator immediately.', mail: require('../lib/emailTemplates').passwordResetEmail({ name: user.name }) });
  res.json({ message: 'Password updated. You can now sign in.' });
}));

router.post('/change-password', requireAuth, ah(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!PASSWORD_RULE.test(newPassword || '')) throw bad('Password must be at least 8 characters and contain letters and numbers');
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (user.passwordHash && !(await bcrypt.compare(String(currentPassword || ''), user.passwordHash))) throw bad('Current password is incorrect');
  if (user.passwordHash && (await bcrypt.compare(String(newPassword), user.passwordHash))) throw bad(SAME_PASSWORD);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 12), mustChangePassword: false } });
  await audit(req, 'PASSWORD_CHANGED', { entityType: 'USER', entityId: user.id });
  res.json({ message: 'Password changed' });
}));

router.get('/me', requireAuth, ah(async (req, res) => res.json({ ...(await sessionPayload(req.user.id)), activeRole: req.activeRole })));

// ── self-service registration request (reviewer / author) verified by EIC ────
router.post('/register-request', strict, ah(async (req, res) => {
  const d = req.body || {};
  const requestedRole = d.requestedRole === 'REVIEWER' ? 'REVIEWER' : 'AUTHOR';
  const email = String(d.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Enter a valid email');
  if (d.isBhutanese && !d.ndiToken && !/^\d{11}$/.test(String(d.cid || ''))) throw bad('Enter a valid 11-digit CID');
  if (!d.isBhutanese && (!d.firstName || !d.lastName || !d.country || !d.affiliation)) throw bad('Fill in all mandatory fields');
  if (requestedRole === 'REVIEWER' && !(d.specialisationIds || []).length) throw bad('Select at least one area of specialisation');
  const message = { message: 'Your request has been received. You will be notified by email once it has been verified.' };
  // BR 5.1.1 #5 – never confirm whether the email/CID already exists; inform the existing holder instead
  const existing = await prisma.user.findFirst({ where: { OR: [{ email }, ...(d.isBhutanese ? [{ cid: String(d.cid) }] : [])] } });
  if (existing) {
    await notifyUser(existing, { title: 'Registration attempt', body: 'Someone tried to register a BJAS account using your email/CID. If this was you, sign in or use "Forgot password". Otherwise, you can ignore this message.' });
    return res.json(message);
  }
  const dup = await prisma.registrationRequest.findFirst({ where: { status: 'PENDING', OR: [{ email }, ...(d.isBhutanese ? [{ cid: String(d.cid) }] : [])] } });
  if (dup) return res.json(message);
  let identity = {};
  let ndiClaim = null;
  if (d.ndiToken) { try { ndiClaim = jwt.verify(String(d.ndiToken), config.jwtSecret).ndi; } catch { ndiClaim = null; } }
  if (d.isBhutanese && ndiClaim?.cid && ndiClaim.cid === String(d.cid)) {
    // identity verified by Bhutan NDI (CID + name from the Foundational ID credential)
    const emp = await fetchEmployee(String(d.cid)).catch(() => null);
    identity = { name: ndiClaim.name, country: 'Bhutan', identitySource: 'NDI', ...(emp || {}) };
  } else if (d.isBhutanese) {
    const citizen = await fetchCitizen(String(d.cid));
    if (!citizen) return res.json(message); // avoid CID enumeration
    const emp = await fetchEmployee(String(d.cid)).catch(() => null);
    identity = { name: citizen.name, country: 'Bhutan', ...(emp || {}), identitySource: emp ? 'ZEST' : 'DCRC' };
  } else {
    identity = { identitySource: 'MANUAL' };
  }
  const data = { ...d, ...identity, email, password: undefined, ndiToken: undefined };
  await prisma.registrationRequest.create({ data: { requestedRole, data, email, cid: d.isBhutanese ? String(d.cid) : null } });
  const { notifyRole } = require('../lib/notify');
  await notifyRole('EIC', { title: 'New registration request', body: `A ${requestedRole.toLowerCase()} registration request from ${data.name || `${d.firstName} ${d.lastName}`} is awaiting verification.`, link: '/app/admin/registration-requests' });
  res.json(message);
}));

// identity lookup used by forms (requires a session or verified guest token) – DCRC + ZESt
router.get('/lookup/cid/:cid', strict, ah(async (req, res) => {
  const auth = (req.headers.authorization || '').replace('Bearer ', '');
  let ok = !!req.user;
  if (!ok && auth) { try { ok = ['guest', 'access'].includes(jwt.verify(auth, config.jwtSecret).typ); } catch { ok = false; } }
  if (!ok) throw new HttpError(401, 'Verification required');
  const cid = String(req.params.cid);
  const citizen = await fetchCitizen(cid);
  if (!citizen) return res.json({ found: false });
  const employee = await fetchEmployee(cid).catch(() => null);
  res.json({ found: true, citizen, employee, lockedFields: ['cid', 'name', 'country', ...(employee ? ['agency', 'division', 'designation', 'academicQualification'] : [])] });
}));

module.exports = router;
module.exports.signGuest = signGuest;
module.exports.PASSWORD_RULE = PASSWORD_RULE;
