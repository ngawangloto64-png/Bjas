const prisma = require('./prisma');

async function audit(req, action, { entityType, entityId, before, after, meta } = {}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: req?.user?.id ?? null,
        role: req?.activeRole ?? null,
        action,
        entityType: entityType ?? null,
        entityId: entityId != null ? String(entityId) : null,
        before: before ?? undefined,
        after: after ?? undefined,
        meta: meta ?? undefined,
        ip: req?.ip ?? null,
      },
    });
  } catch (e) {
    console.error('[audit] failed', e.message);
  }
}
module.exports = { audit };
