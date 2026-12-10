// Background jobs: TAT reminders & escalation (General BR-4), scheduled reports (BR-13)
const cron = require('node-cron');
const prisma = require('../lib/prisma');
const { addWorkingDays } = require('../lib/workingDays');
const { notifyUser, notifyRole } = require('../lib/notify');
const { sendMail } = require('../lib/mailer');
const { runReport, REPORTS } = require('../services/reports');
const { exportReport } = require('../services/exporter');

async function recipients(task) {
  if (task.assigneeUserId) return [task.assigneeUserId];
  const users = await prisma.user.findMany({ where: { active: true, roles: { some: { role: { code: task.assigneeRole || '' } } } }, select: { id: true } });
  return users.map((u) => u.id);
}

async function describe(task) {
  const map = { MANUSCRIPT: 'manuscript', PROPOSAL: 'proposal', ABSTRACT: 'abstract' };
  if (task.entityType === 'REVIEW') {
    const r = await prisma.reviewAssignment.findUnique({ where: { id: task.entityId }, include: { manuscript: true } });
    return r && { ref: `Review of ${r.manuscript.code}`, link: `/app/reviews/${r.id}` };
  }
  const e = await prisma[map[task.entityType]].findUnique({ where: { id: task.entityId } });
  return e && { ref: `${e.code} "${e.title}"`, link: `/app/${map[task.entityType]}s/${e.id}` };
}

async function runTatSweep() {
  const now = new Date();
  const open = await prisma.workflowTask.findMany({ where: { closedAt: null, dueAt: { not: null } } });
  const tats = await prisma.tatSetting.findMany();
  for (const t of open) {
    const tat = tats.find((x) => x.key === t.tatKey);
    const d = await describe(t);
    if (!d) continue;
    // reminder before the deadline
    if (!t.reminderSentAt && t.dueAt > now) {
      const remindFrom = await addWorkingDays(now, tat?.reminderDaysBefore ?? 1);
      if (t.dueAt <= remindFrom) {
        for (const id of await recipients(t)) await notifyUser(id, { title: `Reminder: action due ${t.dueAt.toDateString()}`, body: `${d.ref} requires your action by ${t.dueAt.toDateString()}.`, link: d.link });
        await prisma.workflowTask.update({ where: { id: t.id }, data: { reminderSentAt: now } });
      }
    }
    // TAT completed → notify & escalate
    if (!t.overdueNotifiedAt && t.dueAt <= now) {
      for (const id of await recipients(t)) await notifyUser(id, { title: 'Turnaround time exceeded', body: `The turnaround time for ${d.ref} has been exceeded.${tat?.lockOnExpiry ? ' No further action is possible at this stage; the task has been escalated.' : ''}`, link: d.link });
      if (tat?.escalateToRole) await notifyRole(tat.escalateToRole, { title: 'Escalation: overdue task', body: `${d.ref} is overdue at stage "${t.state}" (due ${t.dueAt.toDateString()}).`, link: d.link });
      await prisma.workflowTask.update({ where: { id: t.id }, data: { overdueNotifiedAt: now } });
    }
  }
}

async function runScheduledReports() {
  const now = new Date();
  const due = (s) => {
    if (!s.lastRunAt) return true;
    const ms = { DAILY: 1, WEEKLY: 7, MONTHLY: 30 }[s.frequency] * 86400000;
    return now - s.lastRunAt >= ms;
  };
  const schedules = (await prisma.reportSchedule.findMany({ where: { active: true } })).filter(due);
  for (const s of schedules) {
    if (!REPORTS[s.reportCode]) continue;
    const users = await prisma.user.findMany({ where: { active: true, roles: { some: { role: { code: s.roleCode } } } } });
    for (const u of users) {
      const r = await runReport(s.reportCode, { user: u, activeRole: s.roleCode }, s.filters || {});
      if (!r || r === 'FORBIDDEN') continue;
      const file = await exportReport(r, s.format);
      await sendMail({ to: u.email, subject: `[BJAS] Scheduled report: ${r.name}`, text: `Attached is your ${s.frequency.toLowerCase()} report "${r.name}".`, attachments: [{ filename: `${r.name}.${file.ext}`, content: Buffer.from(file.buffer) }] }).catch((e) => console.error('[schedule]', e.message));
    }
    await prisma.reportSchedule.update({ where: { id: s.id }, data: { lastRunAt: now } });
  }
}

function start() {
  cron.schedule('*/15 * * * *', () => runTatSweep().catch((e) => console.error('[tat]', e)));
  cron.schedule('0 6 * * *', () => runScheduledReports().catch((e) => console.error('[reports]', e)));
  setTimeout(() => runTatSweep().catch((e) => console.error('[tat]', e)), 5000);
}
module.exports = { start, runTatSweep, runScheduledReports };
