// Dashboards (role-based, live) & reports with exports, drill-down data and scheduling
const express = require('express');
const prisma = require('../lib/prisma');
const { ah, bad, forbidden, notFound } = require('../lib/errors');
const { audit } = require('../lib/audit');
const { addWorkingDays } = require('../lib/workingDays');
const { requireAuth, requireRole } = require('../middleware/auth');
const { reportsForRole, runReport } = require('../services/reports');
const { exportReport } = require('../services/exporter');
const { roleInsights } = require('../services/roleInsights');

const router = express.Router();

// which task assignee-roles each active role works on
const TASK_SCOPE = {
  AUTHOR: { roles: ['owner'] },
  EIC: { roles: ['EIC', 'handler'], pool: ['EIC'] },
  EDITORIAL_BOARD: { roles: ['EIC', 'handler'] },
  REVIEWER: { roles: ['REVIEWER'] },
  COPY_EDITOR: { roles: ['COPY_EDITOR'] },
  PUBLISHER: { roles: ['PUBLISHER'], pool: ['PUBLISHER'] },
  MEMBER_SECRETARY: { roles: ['MEMBER_SECRETARY', 'committee:LRTC:MS', 'committee:LRTC:CHAIR'], pool: ['MEMBER_SECRETARY'] },
  LRAC_MEMBER_SECRETARY: { roles: ['LRAC_MEMBER_SECRETARY', 'committee:LRAC:MS', 'committee:LRAC:CHAIR'], pool: ['LRAC_MEMBER_SECRETARY'] },
  COMMITTEE_MEMBER: { roles: ['committee:LRTC:MS', 'committee:LRTC:CHAIR', 'committee:LRAC:MS', 'committee:LRAC:CHAIR'] },
  ABSTRACT_MANAGER: { roles: ['ABSTRACT_MANAGER'], pool: ['ABSTRACT_MANAGER'] },
  ABSTRACT_COMMITTEE: { roles: ['committee:ABSTRACT:CHAIR'] },
};

async function describeTasks(tasks) {
  const by = (t) => tasks.filter((x) => x.entityType === t).map((x) => x.entityId);
  const [ms, rv, pr, ab] = await Promise.all([
    prisma.manuscript.findMany({ where: { id: { in: by('MANUSCRIPT') } }, select: { id: true, code: true, title: true, status: true } }),
    prisma.reviewAssignment.findMany({ where: { id: { in: by('REVIEW') } }, include: { manuscript: { select: { code: true, title: true } } } }),
    prisma.proposal.findMany({ where: { id: { in: by('PROPOSAL') } }, select: { id: true, code: true, title: true, status: true } }),
    prisma.abstract.findMany({ where: { id: { in: by('ABSTRACT') } }, select: { id: true, code: true, title: true, status: true } }),
  ]);
  const states = await prisma.workflowState.findMany({ include: { workflow: true } });
  const lbl = (wf, s) => states.find((x) => x.workflow.code === wf && x.code === s)?.label || s;
  return tasks.map((t) => {
    let e;
    if (t.entityType === 'MANUSCRIPT') { const m = ms.find((x) => x.id === t.entityId); e = m && { code: m.code, title: m.title, stage: lbl('MANUSCRIPT', m.status), link: `/app/manuscripts/${m.id}`, module: 'Journal' }; }
    if (t.entityType === 'REVIEW') { const r = rv.find((x) => x.id === t.entityId); e = r && { code: r.manuscript.code, title: r.manuscript.title, stage: r.round > 1 ? `Re-review (round ${r.round})` : 'Peer review', link: `/app/reviews/${r.id}`, module: 'Review' }; }
    if (t.entityType === 'PROPOSAL') { const p = pr.find((x) => x.id === t.entityId); e = p && { code: p.code, title: p.title, stage: lbl('PROPOSAL', p.status), link: `/app/proposals/${p.id}`, module: 'Research proposal' }; }
    if (t.entityType === 'ABSTRACT') { const a = ab.find((x) => x.id === t.entityId); e = a && { code: a.code, title: a.title, stage: lbl('ABSTRACT', a.status), link: `/app/abstracts/${a.id}`, module: 'Abstract' }; }
    return e && { id: t.id, ...e, dueAt: t.dueAt, startedAt: t.startedAt, unclaimed: t.assigneeRole === 'EIC' && !t.assigneeUserId };
  }).filter(Boolean);
}

async function myTasks(req) {
  const scope = TASK_SCOPE[req.activeRole];
  if (!scope) return [];
  const tasks = await prisma.workflowTask.findMany({
    where: { closedAt: null, OR: [{ assigneeUserId: req.user.id, assigneeRole: { in: scope.roles } }, ...(scope.pool ? [{ assigneeUserId: null, assigneeRole: { in: scope.pool } }] : [])] },
    orderBy: { dueAt: 'asc' },
  });
  let list = tasks;
  if (req.activeRole === 'EIC') {
    // an EIC never sees editorial tasks for manuscripts they (co-)authored
    const email = req.user.email.toLowerCase();
    const authored = await prisma.manuscript.findMany({ where: { OR: [{ submitterId: req.user.id }, { authorInfo: { path: ['email'], equals: email } }, { contributors: { some: { email } } }] }, select: { id: true } });
    const ids = new Set(authored.map((a) => a.id));
    list = tasks.filter((t) => !(t.entityType === 'MANUSCRIPT' && ids.has(t.entityId)));
  }
  return describeTasks(list);
}

async function bucketTasks(tasks) {
  const now = new Date();
  const soon = await addWorkingDays(now, 1);
  return {
    pending: tasks,
    approaching: tasks.filter((t) => t.dueAt && t.dueAt >= now && t.dueAt <= soon),
    overdue: tasks.filter((t) => t.dueAt && t.dueAt < now),
  };
}

const MS_TERMINAL = ['PUBLISHED', 'REJECTED', 'WITHDRAWN'];
const card = (label, value, link, tone) => ({ label, value, link, tone });

const WIDGETS = {
  async AUTHOR(req) {
    const u = req.user;
    const email = u.email.toLowerCase();
    const own = { OR: [{ submitterId: u.id }, { authorInfo: { path: ['email'], equals: email } }, { contributors: { some: { email } } }] };
    const [ms, props, abs, articles, calls] = await Promise.all([
      prisma.manuscript.findMany({ where: own, select: { id: true, code: true, title: true, status: true } }),
      prisma.proposal.findMany({ where: { submitterId: u.id }, select: { id: true, code: true, title: true, status: true } }),
      prisma.abstract.findMany({ where: { submitterId: u.id }, select: { id: true, code: true, title: true, status: true } }),
      prisma.article.findMany({ where: { manuscript: { submitterId: u.id } }, select: { id: true, title: true, views: true, downloads: true } }),
      prisma.event.findMany({ where: { isPublished: true, openDate: { lte: new Date() }, closeDate: { gte: new Date() } } }),
    ]);
    return {
      cards: [
        card('Manuscripts', ms.length, '/app/manuscripts'), card('Returned for revision', ms.filter((m) => m.status === 'REVISION_REQUIRED').length + props.filter((p) => ['RETURNED', 'REVISION_REQUIRED'].includes(p.status)).length, null, 'warn'),
        card('Awaiting publication consent', ms.filter((m) => m.status === 'AUTHOR_PROOFREADING').length, '/app/manuscripts?status=AUTHOR_PROOFREADING', 'warn'),
        card('Research proposals', props.length, '/app/proposals'), card('Abstracts', abs.length, '/app/abstracts'),
        card('Article views', articles.reduce((s, a) => s + a.views, 0)), card('Article downloads', articles.reduce((s, a) => s + a.downloads, 0)),
      ],
      widgets: [
        { title: 'Published articles', type: 'list', items: articles.map((a) => ({ label: a.title, sub: `${a.views} views · ${a.downloads} downloads`, link: `/articles/${a.id}` })) },
        { title: 'Open calls for abstracts', type: 'list', items: calls.map((c) => ({ label: c.title, sub: `Closes ${c.closeDate.toDateString()}`, link: `/app/abstracts/new?eventId=${c.id}` })) },
      ],
    };
  },
  async EIC(req) {
    const [byStatus, reviews, unclaimed, reviewers] = await Promise.all([
      prisma.manuscript.groupBy({ by: ['status'], _count: true }),
      prisma.reviewAssignment.findMany({ where: { status: { not: 'CANCELLED' }, manuscript: { status: 'UNDER_REVIEW' } }, select: { status: true, dueAt: true, round: true, manuscriptId: true } }),
      prisma.workflowTask.count({ where: { closedAt: null, assigneeRole: 'EIC', assigneeUserId: null } }),
      prisma.user.findMany({ where: { active: true, roles: { some: { role: { code: 'REVIEWER' } } } }, include: { specialisations: { include: { category: true } }, reviews: { where: { status: 'ASSIGNED' }, select: { id: true } } } }),
    ]);
    const s = (codes) => byStatus.filter((x) => [].concat(codes).includes(x.status)).reduce((a, b) => a + b._count, 0);
    const now = new Date();
    const email = req.user.email.toLowerCase();
    const mine = await prisma.manuscript.findMany({ where: { OR: [{ submitterId: req.user.id }, { authorInfo: { path: ['email'], equals: email } }, { contributors: { some: { email } } }] }, select: { id: true, code: true, title: true, status: true } });
    const load = {};
    for (const r of reviewers) for (const sp of r.specialisations) load[sp.category.label] = (load[sp.category.label] || 0) + r.reviews.length;
    return {
      cards: [
        card('Pending initial screening', s('SUBMITTED'), '/app/manuscripts?status=SUBMITTED', 'info'), card('Unclaimed tasks', unclaimed, '/app/manuscripts?status=SUBMITTED', 'warn'),
        card('Reviews received', reviews.filter((r) => r.status === 'SUBMITTED').length), card('Reviews pending', reviews.filter((r) => r.status === 'ASSIGNED').length),
        card('Reviews overdue', reviews.filter((r) => r.status === 'ASSIGNED' && r.dueAt && r.dueAt < now).length, null, 'danger'),
        card('Pending editorial decision', s(['EDITOR_DECISION', 'REVISION_SUBMITTED', 'ACCEPTED']), '/app/manuscripts?status=EDITOR_DECISION,REVISION_SUBMITTED,ACCEPTED', 'info'),
        card('Pending with author', s(['REVISION_REQUIRED', 'AUTHOR_PROOFREADING']), '/app/manuscripts?status=REVISION_REQUIRED,AUTHOR_PROOFREADING'),
      ],
      widgets: [
        { title: 'Reviewer workload by area of specialisation', type: 'chart', chart: { type: 'bar', data: Object.entries(load).map(([name, value]) => ({ name, value })) } },
        { title: 'Manuscripts in which you are an author (handled by another editor)', type: 'list', items: mine.map((m) => ({ label: `${m.code} – ${m.title}`, sub: m.status, link: `/app/manuscripts/${m.id}` })) },
      ],
    };
  },
  async EDITORIAL_BOARD(req) {
    const [notes, byStatus] = await Promise.all([
      prisma.notification.count({ where: { userId: req.user.id, link: { startsWith: '/app/manuscripts/' } } }),
      prisma.manuscript.groupBy({ by: ['status'], _count: true, where: { status: { not: 'DRAFT' } } }),
    ]);
    return {
      cards: [card('Manuscripts notified', notes, '/app/manuscripts'), card('Handling as interim EIC', await prisma.manuscript.count({ where: { handlingEditorId: req.user.id, status: { notIn: MS_TERMINAL } } }), '/app/manuscripts', 'info')],
      widgets: [{ title: 'Journal summary', type: 'chart', chart: { type: 'bar', data: byStatus.map((b) => ({ name: b.status, value: b._count })) } }],
    };
  },
  async REVIEWER(req) {
    const ras = await prisma.reviewAssignment.findMany({ where: { reviewerId: req.user.id, status: { not: 'CANCELLED' } }, include: { manuscript: { select: { code: true, title: true } } } });
    const now = new Date();
    const pending = ras.filter((r) => r.status === 'ASSIGNED');
    return {
      cards: [card('Assigned (pending)', pending.length, '/app/reviews', 'info'), card('Overdue', pending.filter((r) => r.dueAt && r.dueAt < now).length, '/app/reviews', 'danger'), card('Resubmissions awaiting review', pending.filter((r) => r.round > 1).length, '/app/reviews', 'warn'), card('Reviews completed', ras.filter((r) => r.status === 'SUBMITTED').length, '/app/reviews')],
      widgets: [{ title: 'Assigned manuscripts', type: 'list', items: pending.map((r) => ({ label: `${r.manuscript.code} – ${r.manuscript.title}`, sub: r.dueAt ? `Due ${r.dueAt.toDateString()} · ${Math.ceil((r.dueAt - now) / 86400000)} day(s) remaining` : 'No due date', link: `/app/reviews/${r.id}`, overdue: r.dueAt && r.dueAt < now })) }],
    };
  },
  async COPY_EDITOR(req) {
    const ms = await prisma.manuscript.findMany({ where: { copyEditorIds: { has: req.user.id }, status: { in: ['COPY_EDITING', 'READY_TO_PUBLISH', 'PUBLISHED'] } }, select: { id: true, status: true } });
    const overdue = await prisma.workflowTask.count({ where: { closedAt: null, assigneeRole: 'COPY_EDITOR', assigneeUserId: req.user.id, dueAt: { lt: new Date() } } });
    return { cards: [card('Received', ms.length, '/app/manuscripts'), card('Pending', ms.filter((m) => m.status === 'COPY_EDITING').length, '/app/manuscripts?status=COPY_EDITING', 'info'), card('Overdue', overdue, null, 'danger')], widgets: [] };
  },
  async PUBLISHER() {
    const [ready, vols, withDoi, total, reach] = await Promise.all([
      prisma.manuscript.count({ where: { status: 'READY_TO_PUBLISH' } }),
      prisma.volume.findMany({ include: { _count: { select: { articles: true } } }, orderBy: { createdAt: 'desc' }, take: 10 }),
      prisma.article.count({ where: { doi: { not: null } } }), prisma.article.count(),
      prisma.article.aggregate({ _sum: { views: true, downloads: true } }),
    ]);
    return {
      cards: [card('Ready to publish', ready, '/app/publish', 'info'), card('Articles with DOI', withDoi), card('Articles without DOI', total - withDoi, '/app/publish/articles?noDoi=true', 'warn'), card('Article views', reach._sum.views || 0), card('Article downloads', reach._sum.downloads || 0)],
      widgets: [{ title: 'Volumes & issues', type: 'list', items: vols.map((v) => ({ label: `Vol ${v.volume} Issue ${v.issue} (${v.year}) – ${v.title}`, sub: `${v._count.articles} article(s) · ${v.isCurrent ? 'Current' : v.isPublished ? 'Archived' : 'Unpublished'}`, link: '/app/publish/volumes' })) }],
    };
  },
  async MEMBER_SECRETARY() {
    const ps = await prisma.proposal.findMany({ where: { status: { not: 'DRAFT' } }, include: { files: true } });
    const flags = ps.filter((p) => (p.materialTransfer && !p.files.some((f) => f.kind === 'MTA')) || (p.ethicsTypes.includes('HUMAN') && !p.files.some((f) => f.kind === 'HUMAN_CLEARANCE')) || (p.ethicsTypes.includes('ANIMAL') && !p.form3) || p.aiUsed);
    const s = (codes) => ps.filter((p) => [].concat(codes).includes(p.status)).length;
    return {
      cards: [card('Pending initial review', s('SUBMITTED'), '/app/proposals?status=SUBMITTED', 'info'), card('Assigned to committee', s(['LRTC_REVIEW', 'LRAC_REVIEW', 'LRAC_SETUP']), '/app/proposals'), card('Returned to author', s(['RETURNED', 'REVISION_REQUIRED']), '/app/proposals?status=RETURNED,REVISION_REQUIRED', 'warn'), card('Compliance flags', flags.length, null, 'warn')],
      widgets: [{ title: 'Compliance flags (animals, human, MTA, AI)', type: 'list', items: flags.map((p) => ({ label: `${p.code} – ${p.title}`, sub: [p.ethicsTypes.includes('ANIMAL') && 'Animal ethics', p.ethicsTypes.includes('HUMAN') && 'Human participants', p.materialTransfer && 'MTA', p.aiUsed && `AI ${p.aiPercent ?? ''}%`].filter(Boolean).join(' · '), link: `/app/proposals/${p.id}` })) }],
    };
  },
  async LRAC_MEMBER_SECRETARY() {
    const s = (codes) => prisma.proposal.count({ where: { type: 'EXTERNAL', status: { in: [].concat(codes) } } });
    return { cards: [card('External proposals forwarded to LRAC', await s('LRAC_SETUP'), '/app/proposals?status=LRAC_SETUP', 'info'), card('Under LRAC review', await s('LRAC_REVIEW'), '/app/proposals?status=LRAC_REVIEW'), card('Pending LRAC Chair endorsement', await s('LRAC_ENDORSEMENT'), '/app/proposals?status=LRAC_ENDORSEMENT'), card('Returned for revision', await s('REVISION_REQUIRED'), null, 'warn')], widgets: [] };
  },
  async COMMITTEE_MEMBER(req) {
    const cms = await prisma.committeeMember.findMany({ where: { userId: req.user.id, entityType: 'PROPOSAL' }, include: { proposal: { select: { id: true, code: true, title: true, status: true, type: true } } } });
    const active = cms.filter((c) => c.proposal && !['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(c.proposal.status));
    const tasks = await prisma.workflowTask.findMany({ where: { entityType: 'PROPOSAL', entityId: { in: active.map((c) => c.proposal.id) }, closedAt: null } });
    const now = new Date();
    return {
      cards: [
        card('Proposals assigned', active.length, '/app/proposals', 'info'), card('Overdue', tasks.filter((t) => t.dueAt && t.dueAt < now).length, null, 'danger'),
        card('Reviews completed', cms.filter((c) => c.proposal && ['APPROVED', 'REJECTED'].includes(c.proposal.status)).length),
        card('Pending consolidation (as MS)', active.filter((c) => c.role === 'MS' && ['LRTC_REVIEW', 'LRAC_REVIEW'].includes(c.proposal.status) && c.proposal.status.startsWith(c.committee)).length, null, 'info'),
        card('Pending endorsement (as Chair)', active.filter((c) => c.role === 'CHAIR' && c.proposal.status === `${c.committee}_ENDORSEMENT`).length, null, 'warn'),
      ],
      widgets: [{ title: 'Assigned proposals', type: 'list', items: active.map((c) => { const t = tasks.find((x) => x.entityId === c.proposal.id); return { label: `${c.proposal.code} – ${c.proposal.title}`, sub: `${c.committee} ${c.role} · ${c.proposal.status}${t?.dueAt ? ` · due ${t.dueAt.toDateString()}` : ''}`, link: `/app/proposals/${c.proposal.id}`, overdue: t?.dueAt && t.dueAt < now }; }) }],
    };
  },
  async ABSTRACT_MANAGER() {
    const [abs, events] = await Promise.all([prisma.abstract.groupBy({ by: ['status'], _count: true }), prisma.event.findMany({ where: { isPublished: true }, include: { _count: { select: { abstracts: true } } }, orderBy: { closeDate: 'desc' } })]);
    const s = (c) => abs.find((x) => x.status === c)?._count || 0;
    const now = new Date();
    return {
      cards: [card('Pending screening', s('SUBMITTED'), '/app/abstracts?status=SUBMITTED', 'info'), card('With committee', s('COMMITTEE_REVIEW'), '/app/abstracts?status=COMMITTEE_REVIEW'), card('Pending Chairperson', s('CHAIR_ENDORSEMENT'), '/app/abstracts?status=CHAIR_ENDORSEMENT', 'warn'), card('Accepted', s('ACCEPTED'))],
      widgets: [{ title: 'Calls for abstracts', type: 'list', items: events.map((e) => ({ label: e.title, sub: `${e._count.abstracts} abstract(s) · ${e.closeDate > now ? `${Math.ceil((e.closeDate - now) / 86400000)} day(s) until closing` : 'Closed'}`, link: `/app/events` })) }],
    };
  },
  async ABSTRACT_COMMITTEE(req) {
    const cms = await prisma.committeeMember.findMany({ where: { userId: req.user.id, entityType: 'ABSTRACT' }, include: { abstract: { select: { id: true, code: true, title: true, status: true, event: { select: { title: true, reviewDeadline: true } } } } } });
    return {
      cards: [card('Abstracts assigned', cms.length, '/app/abstracts'), card('Pending my endorsement', cms.filter((c) => c.role === 'CHAIR' && c.abstract.status === 'CHAIR_ENDORSEMENT').length, '/app/abstracts?status=CHAIR_ENDORSEMENT', 'warn'), card('Accepted', cms.filter((c) => c.abstract.status === 'ACCEPTED').length), card('Rejected', cms.filter((c) => c.abstract.status === 'REJECTED').length)],
      widgets: [{ title: 'Assigned abstracts', type: 'list', items: cms.map((c) => ({ label: `${c.abstract.code} – ${c.abstract.title}`, sub: `${c.role} · ${c.abstract.status}${c.abstract.event.reviewDeadline ? ` · due ${c.abstract.event.reviewDeadline.toDateString()}` : ''}`, link: `/app/abstracts/${c.abstract.id}` })) }],
    };
  },
  async MANAGEMENT() {
    const [ms, pr, ab, published, overdueTasks, reach] = await Promise.all([
      prisma.manuscript.groupBy({ by: ['status'], _count: true, where: { status: { not: 'DRAFT' } } }),
      prisma.proposal.groupBy({ by: ['status'], _count: true, where: { status: { not: 'DRAFT' } } }),
      prisma.abstract.groupBy({ by: ['status'], _count: true, where: { status: { not: 'DRAFT' } } }),
      prisma.manuscript.findMany({ where: { status: 'PUBLISHED' }, select: { submittedAt: true, article: { select: { publishedAt: true } } } }),
      prisma.workflowTask.findMany({ where: { closedAt: null, dueAt: { lt: new Date() } }, select: { entityType: true, state: true } }),
      prisma.article.aggregate({ _sum: { views: true, downloads: true }, _count: true }),
    ]);
    const cycle = published.filter((p) => p.submittedAt && p.article).map((p) => (p.article.publishedAt - p.submittedAt) / 86400000);
    const byStage = overdueTasks.reduce((a, t) => { const k = `${t.entityType}: ${t.state}`; a[k] = (a[k] || 0) + 1; return a; }, {});
    const worst = Object.entries(byStage).sort((a, b) => b[1] - a[1])[0];
    const sum = (g) => g.reduce((a, b) => a + b._count, 0);
    return {
      cards: [card('Manuscripts', sum(ms), '/app/reports?code=EIC'), card('Research proposals', sum(pr), '/app/reports?code=PROPOSALS'), card('Abstracts', sum(ab), '/app/reports?code=ABSTRACTS'), card('Avg. days submission → publication', cycle.length ? Math.round(cycle.reduce((a, b) => a + b, 0) / cycle.length) : '—'), card('Stage with most overdue', worst ? `${worst[0]} (${worst[1]})` : 'None', null, worst ? 'danger' : undefined), card('Articles published', reach._count), card('Total views', reach._sum.views || 0), card('Total downloads', reach._sum.downloads || 0)],
      widgets: [
        { title: 'Journal pipeline', type: 'chart', chart: { type: 'bar', data: ms.map((x) => ({ name: x.status, value: x._count })) } },
        { title: 'Research proposals', type: 'chart', chart: { type: 'pie', data: pr.map((x) => ({ name: x.status, value: x._count })) } },
        { title: 'Abstracts', type: 'chart', chart: { type: 'pie', data: ab.map((x) => ({ name: x.status, value: x._count })) } },
        { title: 'Overdue by stage', type: 'chart', chart: { type: 'bar', data: Object.entries(byStage).map(([name, value]) => ({ name, value })) } },
      ],
    };
  },
  async SYSTEM_ADMIN() {
    const since = new Date(Date.now() - 7 * 86400000);
    const stalledSince = new Date(Date.now() - 30 * 86400000);
    const [users, active, regs, overdue, stalled, notif, masterChanges, logins, failed] = await Promise.all([
      prisma.user.count(), prisma.user.count({ where: { active: true } }), prisma.registrationRequest.count({ where: { status: 'PENDING' } }),
      prisma.workflowTask.groupBy({ by: ['entityType'], where: { closedAt: null, dueAt: { lt: new Date() } }, _count: true }),
      prisma.workflowTask.count({ where: { closedAt: null, startedAt: { lt: stalledSince } } }),
      prisma.notification.groupBy({ by: ['emailStatus'], where: { createdAt: { gte: since } }, _count: true }),
      prisma.auditLog.findMany({ where: { action: { startsWith: 'MASTER_' } }, orderBy: { createdAt: 'desc' }, take: 8 }),
      prisma.auditLog.count({ where: { action: 'LOGIN', createdAt: { gte: since } } }),
      prisma.auditLog.count({ where: { action: 'LOGIN_FAILED', createdAt: { gte: since } } }),
    ]);
    return {
      insights: await adminInsights({ users, active, regs, overdue, stalled }),
      cards: [card('Users (active)', `${active} / ${users}`, '/app/admin/users'), card('Pending user requests', regs, '/app/admin/registration-requests', 'warn'), card('Overdue records', overdue.reduce((a, b) => a + b._count, 0), null, 'danger'), card('Stalled > 30 days', stalled, null, 'warn'), card('Logins (7 days)', logins, '/app/admin/audit?q=LOGIN'), card('Failed logins (7 days)', failed, '/app/admin/audit?q=LOGIN_FAILED', failed ? 'danger' : undefined)],
      widgets: [
        { title: 'Notification health (7 days)', type: 'chart', chart: { type: 'pie', data: notif.map((n) => ({ name: n.emailStatus, value: n._count })) } },
        { title: 'Overdue by module', type: 'chart', chart: { type: 'bar', data: overdue.map((o) => ({ name: o.entityType, value: o._count })) } },
        { title: 'Recent master data changes', type: 'list', items: masterChanges.map((m) => ({ label: `${m.action} – ${m.entityType}`, sub: m.createdAt.toLocaleString(), link: '/app/admin/audit' })) },
      ],
    };
  },
};
// ── System Admin "glass" dashboard data: hero, KPI trends (14 days), active users, this week ──
const DAY = 86400000;
function dailySeries(dates, days = 14) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const first = start.getTime() - (days - 1) * DAY;
  const out = Array(days).fill(0);
  for (const d of dates) { const i = Math.floor((new Date(d).getTime() - first) / DAY); if (i >= 0 && i < days) out[i] += 1; }
  return out;
}
const sum = (a) => a.reduce((x, y) => x + y, 0);
function weekChange(series) {
  const cur = sum(series.slice(-7)); const prev = sum(series.slice(-14, -7));
  if (!prev) return cur ? 100 : 0;
  return Math.round(((cur - prev) / prev) * 100);
}

async function adminInsights({ users, active, regs, overdue, stalled }) {
  const since14 = new Date(Date.now() - 14 * DAY);
  const weekEnd = new Date(Date.now() + 7 * DAY);
  const [logins, ms, pr, ab, notes, openTasks, dueSoon, recentLogins, events, holidays] = await Promise.all([
    prisma.auditLog.findMany({ where: { action: 'LOGIN', createdAt: { gte: since14 } }, select: { createdAt: true } }),
    prisma.manuscript.findMany({ where: { submittedAt: { gte: since14 } }, select: { submittedAt: true } }),
    prisma.proposal.findMany({ where: { submittedAt: { gte: since14 } }, select: { submittedAt: true } }),
    prisma.abstract.findMany({ where: { submittedAt: { gte: since14 } }, select: { submittedAt: true } }),
    prisma.notification.findMany({ where: { createdAt: { gte: since14 } }, select: { createdAt: true, emailStatus: true } }),
    prisma.workflowTask.count({ where: { closedAt: null } }),
    prisma.workflowTask.findMany({ where: { closedAt: null, dueAt: { lte: weekEnd } }, orderBy: { dueAt: 'asc' }, take: 6 }),
    prisma.auditLog.findMany({ where: { action: 'LOGIN', userId: { not: null } }, orderBy: { createdAt: 'desc' }, take: 60, select: { userId: true } }),
    prisma.event.findMany({ where: { isPublished: true, OR: [{ closeDate: { gte: new Date(), lte: weekEnd } }, { eventFrom: { gte: new Date(), lte: weekEnd } }] } }),
    prisma.holiday.findMany({ where: { date: { gte: new Date(new Date().setHours(0, 0, 0, 0)), lte: weekEnd } } }),
  ]);
  const overdueTotal = overdue.reduce((a, b) => a + b._count, 0);
  const loginSeries = dailySeries(logins.map((l) => l.createdAt));
  const subSeries = dailySeries([...ms, ...pr, ...ab].map((x) => x.submittedAt));
  const noteSeries = dailySeries(notes.map((n) => n.createdAt));
  const delivered = notes.filter((n) => n.emailStatus === 'SENT').length;
  const failed = notes.filter((n) => n.emailStatus === 'FAILED').length;
  const deliveryRate = delivered + failed ? Math.round((delivered / (delivered + failed)) * 1000) / 10 : 100;

  const ids = [...new Set(recentLogins.map((l) => l.userId))].slice(0, 6);
  const recent = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, image: true } }) : [];
  const taskItems = await describeTasks(dueSoon);

  const onTrackPct = openTasks ? Math.round(((openTasks - overdueTotal) / openTasks) * 100) : 100;
  const healthy = overdueTotal === 0 && stalled === 0;
  const subs7 = sum(subSeries.slice(-7));
  return {
    role: 'SYSTEM_ADMIN', roleLabel: 'System Admin',
    people: ids.map((id) => recent.find((u) => u.id === id)).filter(Boolean),
    hero: {
      badge: `System health · ${active} users active`,
      title: healthy ? { lead: 'Your system is on a', em: 'roll', tail: 'this week' } : { lead: `${overdueTotal + stalled} records need`, em: 'attention', tail: 'today' },
      text: `${onTrackPct}% of open workflow tasks are on schedule and ${subs7} new submission${subs7 === 1 ? '' : 's'} arrived this week.`,
      stats: [[openTasks, 'open tasks'], [regs, 'user requests'], [overdueTotal, 'overdue']],
      ringPct: onTrackPct, ringLabel: 'on track',
      onTrackPct,
      openTasks, overdue: overdueTotal, stalled, pendingRequests: regs,
      activeUsers: active, totalUsers: users,
      submissionsThisWeek: sum(subSeries.slice(-7)),
    },
    recentUsers: ids.map((id) => recent.find((u) => u.id === id)).filter(Boolean),
    kpis: [
      { key: 'users', label: 'Active users', value: active, sub: `${users} registered · ${regs} pending`, series: loginSeries, change: weekChange(loginSeries), link: '/app/admin/users' },
      { key: 'submissions', label: 'New submissions', value: sum(subSeries.slice(-7)), sub: 'manuscripts, proposals & abstracts · 7 days', series: subSeries, change: weekChange(subSeries), link: '/app/reports' },
      { key: 'overdue', label: 'Overdue records', value: overdueTotal, sub: `${stalled} stalled > 30 days`, series: null, change: null, accent: true, link: '/app/admin/audit' },
      { key: 'delivery', label: 'Notification delivery', value: `${deliveryRate}%`, sub: `${sum(noteSeries.slice(-7))} sent this week · ${failed} failed`, series: noteSeries, change: weekChange(noteSeries), link: '/app/admin/audit' },
    ],
    schedule: [
      ...taskItems.map((t) => ({ at: t.dueAt, title: `${t.code} – ${t.stage}`, sub: t.title, link: t.link, kind: t.dueAt && new Date(t.dueAt) < new Date() ? 'overdue' : 'due' })),
      ...events.flatMap((e) => [
        e.closeDate >= new Date() && e.closeDate <= weekEnd ? { at: e.closeDate, title: 'Abstract deadline', sub: e.title, link: '/app/events', kind: 'deadline' } : null,
        e.eventFrom >= new Date() && e.eventFrom <= weekEnd ? { at: e.eventFrom, title: e.title, sub: e.venue, link: '/app/events', kind: 'event' } : null,
      ]).filter(Boolean),
      ...holidays.map((h) => ({ at: h.date, title: h.name, sub: 'Government holiday', kind: 'holiday' })),
    ].sort((a, b) => new Date(a.at) - new Date(b.at)).slice(0, 6),
  };
}

WIDGETS.WEB_MANAGER = async () => ({ cards: [card('CMS pages', await prisma.cmsPage.count(), '/app/admin/cms'), card('Announcements', await prisma.announcement.count(), '/app/admin/cms')], widgets: [] });

// small counters for the navigation rail badges (role-aware, cheap)
router.get('/nav-badges', requireAuth, ah(async (req, res) => {
  const role = req.activeRole;
  const [tasks, unread, regs, reviews] = await Promise.all([
    myTasks(req).then((t) => t.length).catch(() => 0),
    prisma.notification.count({ where: { userId: req.user.id, read: false } }),
    ['EIC', 'SYSTEM_ADMIN'].includes(role) ? prisma.registrationRequest.count({ where: { status: 'PENDING' } }) : 0,
    role === 'REVIEWER' ? prisma.reviewAssignment.count({ where: { reviewerId: req.user.id, status: 'ASSIGNED' } }) : 0,
  ]);
  res.json({ '/app': tasks, '/app/admin/registration-requests': regs, '/app/reviews': reviews, unread });
}));

router.get('/dashboard', requireAuth, ah(async (req, res) => {
  const tasks = await bucketTasks(await myTasks(req));
  const widgets = WIDGETS[req.activeRole] ? await WIDGETS[req.activeRole](req) : { cards: [], widgets: [] };
  // glass-dashboard data: admin has its own system-wide insights, every other role gets role insights
  if (!widgets.insights) widgets.insights = await roleInsights(req, tasks);
  res.json({ role: req.activeRole, refreshedAt: new Date(), tasks, ...widgets });
}));

// ── reports ──────────────────────────────────────────────────────────────────
router.get('/reports', requireAuth, ah(async (req, res) => {
  // admins scheduling reports may pick any report (?all=true)
  if (req.query.all === 'true' && ['SYSTEM_ADMIN', 'MANAGEMENT'].includes(req.activeRole)) return res.json(reportsForRole('MANAGEMENT'));
  res.json(reportsForRole(req.activeRole));
}));

router.get('/reports/:code', requireAuth, ah(async (req, res) => {
  const r = await runReport(req.params.code, req, req.query);
  if (!r) throw notFound();
  if (r === 'FORBIDDEN') throw forbidden();
  await audit(req, 'REPORT_VIEW', { entityType: 'REPORT', entityId: req.params.code, meta: { filters: req.query } });
  res.json(r);
}));

router.get('/reports/:code/export', requireAuth, ah(async (req, res) => {
  const { format = 'xlsx', ...filters } = req.query;
  if (!['xlsx', 'pdf', 'pptx'].includes(format)) throw bad('Unsupported format');
  const r = await runReport(req.params.code, req, filters);
  if (!r) throw notFound();
  if (r === 'FORBIDDEN') throw forbidden();
  const file = await exportReport(r, format);
  await audit(req, 'REPORT_EXPORT', { entityType: 'REPORT', entityId: req.params.code, meta: { format, filters } });
  const name = `${r.name.replace(/[^\w]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.${file.ext}`;
  res.setHeader('Content-Type', file.mime);
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(Buffer.from(file.buffer));
}));

// client-side (PNG/SVG) exports are logged here
router.post('/reports/:code/export-log', requireAuth, ah(async (req, res) => {
  await audit(req, 'REPORT_EXPORT', { entityType: 'REPORT', entityId: req.params.code, meta: { format: req.body.format, filters: req.body.filters, chart: req.body.chart } });
  res.json({ ok: true });
}));

// scheduled reports (BR-13)
router.get('/report-schedules', requireRole('SYSTEM_ADMIN', 'MANAGEMENT'), ah(async (_req, res) => res.json(await prisma.reportSchedule.findMany({ orderBy: { createdAt: 'desc' } }))));
router.post('/report-schedules', requireRole('SYSTEM_ADMIN', 'MANAGEMENT'), ah(async (req, res) => {
  const b = req.body;
  if (!['DAILY', 'WEEKLY', 'MONTHLY'].includes(b.frequency)) throw bad('Invalid frequency');
  const s = await prisma.reportSchedule.create({ data: { reportCode: b.reportCode, roleCode: b.roleCode, frequency: b.frequency, format: ['xlsx', 'pdf', 'pptx'].includes(b.format) ? b.format : 'xlsx', filters: b.filters || {}, createdById: req.user.id } });
  await audit(req, 'REPORT_SCHEDULE_CREATE', { entityType: 'REPORT_SCHEDULE', entityId: s.id, after: s });
  res.status(201).json(s);
}));
router.delete('/report-schedules/:id', requireRole('SYSTEM_ADMIN', 'MANAGEMENT'), ah(async (req, res) => {
  await prisma.reportSchedule.delete({ where: { id: Number(req.params.id) } });
  await audit(req, 'REPORT_SCHEDULE_DELETE', { entityType: 'REPORT_SCHEDULE', entityId: req.params.id });
  res.json({ ok: true });
}));

module.exports = router;
