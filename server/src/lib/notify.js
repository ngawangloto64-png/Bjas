// In-system + email notifications (General BR-3). Every notification is persisted so
// that "notification health" can be reported on the System Admin dashboard.
const prisma = require('./prisma');
const { sendMail } = require('./mailer');
const config = require('./config');

// `mail` (optional) replaces the plain email with a branded one: { subject, html, text, attachments }
async function notifyUser(userOrId, { title, body, link, mail }) {
  const user = typeof userOrId === 'number'
    ? await prisma.user.findUnique({ where: { id: userOrId }, select: { id: true, email: true, active: true } })
    : userOrId;
  if (!user) return;
  return deliver({ userId: user.id, email: user.email, title, body, link, mail, skipEmail: user.active === false });
}

async function notifyEmail(email, { title, body, link, mail }) {
  return deliver({ userId: null, email, title, body, link, mail });
}

async function deliver({ userId, email, title, body, link, mail, skipEmail }) {
  const n = await prisma.notification.create({ data: { userId, email, title, body, link, emailStatus: skipEmail ? 'SKIPPED' : 'PENDING' } });
  if (skipEmail || !email) return n;
  // fire-and-forget email so workflow actions are never blocked by SMTP latency
  setImmediate(async () => {
    try {
      const url = link ? `${config.clientUrl}${link}` : config.clientUrl;
      if (mail) await sendMail({ to: email, ...mail });
      else await sendMail({ to: email, subject: `[BJAS] ${title}`, text: `${body}\n\n${url}`, html: `<p>${escapeHtml(body).replace(/\n/g, '<br>')}</p><p><a href="${url}">Open in BJAS</a></p>` });
      await prisma.notification.update({ where: { id: n.id }, data: { emailStatus: 'SENT' } });
    } catch (e) {
      await prisma.notification.update({ where: { id: n.id }, data: { emailStatus: 'FAILED', emailError: String(e.message).slice(0, 500) } });
    }
  });
  return n;
}

async function usersWithRole(roleCode) {
  return prisma.user.findMany({ where: { active: true, roles: { some: { role: { code: roleCode } } } }, select: { id: true, email: true, active: true } });
}

async function notifyRole(roleCode, payload) {
  const users = await usersWithRole(roleCode);
  await Promise.all(users.map((u) => notifyUser(u, payload)));
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

module.exports = { notifyUser, notifyEmail, notifyRole, usersWithRole };
