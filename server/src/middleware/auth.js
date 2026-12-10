const jwt = require('jsonwebtoken');
const prisma = require('../lib/prisma');
const config = require('../lib/config');
const { HttpError, forbidden } = require('../lib/errors');

// Loads user + roles + permissions; resolves the active role from the X-Active-Role header
// so that multi-role users can switch roles within one session (BR 5.1.1 #8, BR-6).
async function authenticate(req, _res, next) {
  try {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return next();
    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.typ === 'guest') { req.guest = { email: payload.email, ndi: payload.ndi }; return next(); }
    if (payload.typ !== 'access') return next();
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    if (!user || !user.active) return next();
    const roleCodes = user.roles.filter((r) => r.role.active).map((r) => r.role.code);
    const requested = req.headers['x-active-role'];
    const activeRole = requested && roleCodes.includes(requested) ? requested : roleCodes[0] || null;
    const activeRoleObj = user.roles.find((r) => r.role.code === activeRole)?.role;
    req.user = { ...user, passwordHash: undefined, roleCodes };
    req.activeRole = activeRole;
    req.permissions = new Set((activeRoleObj?.permissions || []).map((p) => `${p.permission.module}:${p.permission.action}`));
    next();
  } catch (e) {
    next();
  }
}

function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Authentication required'));
  next();
}

// role check against the ACTIVE role
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'Authentication required'));
    if (req.activeRole === 'SYSTEM_ADMIN' || roles.includes(req.activeRole)) return next();
    next(forbidden());
  };
}

// permission check (module:action) against the active role's permission set
function requirePerm(module, action) {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'Authentication required'));
    if (req.activeRole === 'SYSTEM_ADMIN' || req.permissions.has(`${module}:${action}`)) return next();
    next(forbidden());
  };
}

// accepts either a logged-in user or a verified guest (email OTP / NDI) – used for public manuscript upload
function requireUserOrGuest(req, _res, next) {
  if (req.user) return next();
  if (req.guest?.email) {
    req.user = { id: 0, email: req.guest.email, cid: req.guest.ndi?.cid || null, name: req.guest.ndi?.name || req.guest.email, roleCodes: ['GUEST'], isGuest: true };
    req.activeRole = 'GUEST';
    req.permissions = new Set();
    return next();
  }
  next(new HttpError(401, 'Authentication or email verification required'));
}

module.exports = { authenticate, requireAuth, requireRole, requirePerm, requireUserOrGuest };
