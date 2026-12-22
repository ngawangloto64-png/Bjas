// Data for the "glassy" role dashboards: hero, week schedule, KPI cards with 14-day trends, team avatars.
// Every role gets the same shape so the client renders one layout. Identities are never exposed
// across the double-blind boundary: authors and reviewers get no team avatars, and KPIs are counts only.
const prisma = require('../lib/prisma');

const DAY = 86400000;
const ROLE_LABEL = {
  AUTHOR: 'Author / Researcher', EIC: 'Editor-in-Chief', EDITORIAL_BOARD: 'Editorial Board', REVIEWER: 'Reviewer', COPY_EDITOR: 'Copy Editor',
  PUBLISHER: 'Publisher', MEMBER_SECRETARY: 'Member Secretary', LRAC_MEMBER_SECRETARY: 'LRAC Member Secretary', COMMITTEE_MEMBER: 'Committee Member',
  ABSTRACT_MANAGER: 'Abstract Manager', ABSTRACT_COMMITTEE: 'Abstract Committee', MANAGEMENT: 'Management', WEB_MANAGER: 'Web Manager', SYSTEM_ADMIN: 'System Admin',
};
// roles whose dashboards may show colleague avatars (staff only – never authors/reviewers: double-blind)
const STAFF = ['SYSTEM_ADMIN', 'EIC', 'EDITORIAL_BOARD', 'COPY_EDITOR', 'PUBLISHER', 'MEMBER_SECRETARY', 'LRAC_MEMBER_SECRETARY', 'COMMITTEE_MEMBER', 'ABSTRACT_MANAGER', 'ABSTRACT_COMMITTEE', 'MANAGEMENT', 'WEB_MANAGER'];

const since14 = () => new Date(Date.now() - 14 * DAY);
function dailySeries(dates, days = 14) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const first = start.getTime() - (days - 1) * DAY;
  const out = Array(days).fill(0);
  for (const d of dates) { if (!d) continue; const i = Math.floor((new Date(d).getTime() - first) / DAY); if (i >= 0 && i < days) out[i] += 1; }
  return out;
}
const sum = (a) => a.reduce((x, y) => x + y, 0);
function weekChange(series) {
  const cur = sum(series.slice(-7)); const prev = sum(series.slice(-14, -7));
  if (!prev) return cur ? 100 : 0;
  return Math.round(((cur - prev) / prev) * 100);
}
// KPI from a list of dates: value = last 7 days, sparkline = 14 days
const trendKpi = (key, label, dates, sub, link) => {
  const s = dailySeries(dates);
  return { key, label, value: sum(s.slice(-7)), sub, series: s, change: weekChange(s), link };
};
const countKpi = (key, label, value, sub, link, accent = false) => ({ key, label, value, sub, series: null, change: null, link, accent });
const hist = (where) => prisma.workflowHistory.findMany({ where: { createdAt: { gte: since14() }, ...where }, select: { createdAt: true } }).then((r) => r.map((x) => x.createdAt));

const KPIS = {
  async AUTHOR(u) {
    const email = u.email.toLowerCase();
    const own = { OR: [{ submitterId: u.id }, { authorInfo: { path: ['email'], equals: email } }, { contributors: { some: { email } } }] };
    const [ms, pr, ab, inProgress, stats] = await Promise.all([
      prisma.manuscript.findMany({ where: { ...own, submittedAt: { gte: since14() } }, select: { submittedAt: true } }),
      prisma.proposal.findMany({ where: { submitterId: u.id, submittedAt: { gte: since14() } }, select: { submittedAt: true } }),
      prisma.abstract.findMany({ where: { submitterId: u.id, submittedAt: { gte: since14() } }, select: { submittedAt: true } }),
      prisma.manuscript.count({ where: { ...own, status: { notIn: ['DRAFT', 'PUBLISHED', 'REJECTED', 'WITHDRAWN'] } } }),
      prisma.articleStat.findMany({ where: { createdAt: { gte: since14() }, article: { manuscript: { submitterId: u.id } } }, select: { type: true, createdAt: true } }),
    ]);
    return [
      { ...trendKpi('submissions', 'My submissions', [...ms, ...pr, ...ab].map((x) => x.submittedAt), 'manuscripts, proposals & abstracts · 7 days', '/app/manuscripts'), icon: 'files' },
      { ...countKpi('inprogress', 'In progress', inProgress, 'manuscripts moving through review', '/app/manuscripts', true), icon: 'clock' },
      { ...trendKpi('views', 'Article views', stats.filter((s) => s.type === 'VIEW').map((s) => s.createdAt), 'your published articles · 7 days', '/app/reports'), icon: 'eye' },
      { ...trendKpi('downloads', 'Downloads', stats.filter((s) => s.type === 'DOWNLOAD').map((s) => s.createdAt), 'your published articles · 7 days', '/app/reports'), icon: 'download' },
    ];
  },
  async EIC() {
    const [ms, reviews, pendingDecision, published] = await Promise.all([
      prisma.manuscript.findMany({ where: { submittedAt: { gte: since14() } }, select: { submittedAt: true } }),
      prisma.reviewAssignment.findMany({ where: { submittedAt: { gte: since14() } }, select: { submittedAt: true } }),
      prisma.manuscript.count({ where: { status: { in: ['EDITOR_DECISION', 'REVISION_SUBMITTED', 'SUBMITTED'] } } }),
      prisma.article.findMany({ where: { createdAt: { gte: since14() } }, select: { createdAt: true } }),
    ]);
    return [
      { ...trendKpi('new', 'New manuscripts', ms.map((x) => x.submittedAt), 'submitted · 7 days', '/app/manuscripts'), icon: 'files' },
      { ...trendKpi('reviews', 'Reviews received', reviews.map((x) => x.submittedAt), 'from reviewers · 7 days', '/app/manuscripts'), icon: 'check' },
      { ...countKpi('decision', 'Awaiting editorial action', pendingDecision, 'screening & decisions', '/app/manuscripts?status=SUBMITTED,EDITOR_DECISION,REVISION_SUBMITTED', true), icon: 'alert' },
      { ...trendKpi('published', 'Articles published', published.map((x) => x.createdAt), '7 days', '/app/reports?code=EIC'), icon: 'book' },
    ];
  },
  async EDITORIAL_BOARD(u) {
    const [notified, handling, accepted, rejected] = await Promise.all([
      prisma.notification.findMany({ where: { userId: u.id, link: { startsWith: '/app/manuscripts/' }, createdAt: { gte: since14() } }, select: { createdAt: true } }),
      prisma.manuscript.count({ where: { handlingEditorId: u.id, status: { notIn: ['PUBLISHED', 'REJECTED', 'WITHDRAWN'] } } }),
      hist({ entityType: 'MANUSCRIPT', action: 'ACCEPT' }),
      hist({ entityType: 'MANUSCRIPT', action: { in: ['REJECT', 'REJECT_SCREENING'] } }),
    ]);
    return [
      { ...trendKpi('notified', 'Manuscripts notified', notified.map((x) => x.createdAt), '7 days', '/app/manuscripts'), icon: 'bell' },
      { ...countKpi('handling', 'Handling (interim EIC)', handling, 'manuscripts assigned to you', '/app/manuscripts', true), icon: 'alert' },
      { ...trendKpi('accepted', 'Accepted', accepted, 'journal-wide · 7 days', '/app/reports'), icon: 'check' },
      { ...trendKpi('rejected', 'Rejected', rejected, 'journal-wide · 7 days', '/app/reports'), icon: 'x' },
    ];
  },
  async REVIEWER(u) {
    const [mine] = await Promise.all([prisma.reviewAssignment.findMany({ where: { reviewerId: u.id, status: { not: 'CANCELLED' } }, select: { createdAt: true, submittedAt: true, dueAt: true, status: true } })]);
    const done = mine.filter((r) => r.submittedAt);
    const onTime = done.length ? Math.round((done.filter((r) => !r.dueAt || r.submittedAt <= r.dueAt).length / done.length) * 100) : 100;
    return [
      { ...trendKpi('assigned', 'Reviews assigned', mine.map((r) => r.createdAt), '7 days', '/app/reviews'), icon: 'files' },
      { ...countKpi('pending', 'Pending reviews', mine.filter((r) => r.status === 'ASSIGNED').length, 'awaiting your report', '/app/reviews', true), icon: 'alert' },
      { ...trendKpi('completed', 'Reviews completed', done.map((r) => r.submittedAt), '7 days', '/app/reviews'), icon: 'check' },
      { ...countKpi('ontime', 'On-time rate', `${onTime}%`, `${done.length} review${done.length === 1 ? '' : 's'} submitted in total`, '/app/reports'), icon: 'clock' },
    ];
  },
  async COPY_EDITOR(u) {
    const mine = await prisma.manuscript.findMany({ where: { copyEditorIds: { has: u.id } }, select: { id: true, status: true } });
    const ids = mine.map((m) => m.id);
    const [received, completed] = await Promise.all([
      hist({ entityType: 'MANUSCRIPT', entityId: { in: ids }, toState: 'COPY_EDITING' }),
      hist({ entityType: 'MANUSCRIPT', entityId: { in: ids }, action: 'COMPLETE_COPYEDIT' }),
    ]);
    const overdue = await prisma.workflowTask.count({ where: { closedAt: null, assigneeRole: 'COPY_EDITOR', assigneeUserId: u.id, dueAt: { lt: new Date() } } });
    return [
      { ...trendKpi('received', 'Received', received, 'for copy editing · 7 days', '/app/manuscripts'), icon: 'files' },
      { ...countKpi('pending', 'In copy editing', mine.filter((m) => m.status === 'COPY_EDITING').length, 'awaiting your edit', '/app/manuscripts?status=COPY_EDITING', true), icon: 'alert' },
      { ...trendKpi('completed', 'Completed', completed, '7 days', '/app/manuscripts'), icon: 'check' },
      { ...countKpi('overdue', 'Overdue', overdue, 'past the copy-editing TAT', '/app/manuscripts'), icon: 'clock' },
    ];
  },
  async PUBLISHER() {
    const [ready, articles, stats] = await Promise.all([
      prisma.manuscript.count({ where: { status: 'READY_TO_PUBLISH' } }),
      prisma.article.findMany({ where: { createdAt: { gte: since14() } }, select: { createdAt: true } }),
      prisma.articleStat.findMany({ where: { createdAt: { gte: since14() } }, select: { type: true, createdAt: true } }),
    ]);
    return [
      { ...countKpi('ready', 'Ready to publish', ready, 'copy-edited & waiting', '/app/publish', true), icon: 'alert' },
      { ...trendKpi('published', 'Articles published', articles.map((a) => a.createdAt), '7 days', '/app/publish/articles'), icon: 'book' },
      { ...trendKpi('views', 'Article views', stats.filter((s) => s.type === 'VIEW').map((s) => s.createdAt), 'portal · 7 days', '/app/reports?code=PUBLISHER'), icon: 'eye' },
      { ...trendKpi('downloads', 'Downloads', stats.filter((s) => s.type === 'DOWNLOAD').map((s) => s.createdAt), 'portal · 7 days', '/app/reports?code=PUBLISHER'), icon: 'download' },
    ];
  },
  async MEMBER_SECRETARY(u, role) {
    const scope = role === 'LRAC_MEMBER_SECRETARY' ? { type: 'EXTERNAL' } : role === 'COMMITTEE_MEMBER' ? { committee: { some: { userId: u.id } } } : {};
    const waitingStates = { MEMBER_SECRETARY: ['SUBMITTED'], LRAC_MEMBER_SECRETARY: ['LRAC_SETUP'], COMMITTEE_MEMBER: ['LRTC_REVIEW', 'LRTC_ENDORSEMENT', 'LRAC_REVIEW', 'LRAC_ENDORSEMENT'] }[role];
    const [submitted, waiting, approved, returned] = await Promise.all([
      prisma.proposal.findMany({ where: { ...scope, submittedAt: { gte: since14() } }, select: { submittedAt: true } }),
      prisma.proposal.count({ where: { ...scope, status: { in: waitingStates } } }),
      prisma.proposal.findMany({ where: { ...scope, endorsedAt: { gte: since14() } }, select: { endorsedAt: true } }),
      prisma.proposal.count({ where: { ...scope, status: { in: ['RETURNED', 'REVISION_REQUIRED'] } } }),
    ]);
    return [
      { ...trendKpi('submitted', 'Proposals received', submitted.map((p) => p.submittedAt), '7 days', '/app/proposals'), icon: 'files' },
      { ...countKpi('waiting', role === 'COMMITTEE_MEMBER' ? 'With your committees' : 'Awaiting your action', waiting, 'research proposals', '/app/proposals', true), icon: 'alert' },
      { ...trendKpi('approved', 'Approved / endorsed', approved.map((p) => p.endorsedAt), '7 days', '/app/proposals?status=APPROVED'), icon: 'check' },
      { ...countKpi('returned', 'Returned for revision', returned, 'with researchers', '/app/proposals?status=RETURNED,REVISION_REQUIRED'), icon: 'clock' },
    ];
  },
  async ABSTRACT_MANAGER(u, role) {
    const scope = role === 'ABSTRACT_COMMITTEE' ? { committee: { some: { userId: u.id } } } : {};
    const [received, pending, accepted, openCalls] = await Promise.all([
      prisma.abstract.findMany({ where: { ...scope, submittedAt: { gte: since14() } }, select: { submittedAt: true } }),
      prisma.abstract.count({ where: { ...scope, status: { in: role === 'ABSTRACT_COMMITTEE' ? ['CHAIR_ENDORSEMENT', 'COMMITTEE_REVIEW'] : ['SUBMITTED', 'COMMITTEE_REVIEW'] } } }),
      hist({ entityType: 'ABSTRACT', action: 'ENDORSE' }),
      prisma.event.count({ where: { isPublished: true, openDate: { lte: new Date() }, closeDate: { gte: new Date() } } }),
    ]);
    return [
      { ...trendKpi('received', 'Abstracts received', received.map((a) => a.submittedAt), '7 days', '/app/abstracts'), icon: 'files' },
      { ...countKpi('pending', role === 'ABSTRACT_COMMITTEE' ? 'Awaiting endorsement' : 'Awaiting screening / review', pending, 'abstracts', '/app/abstracts', true), icon: 'alert' },
      { ...trendKpi('accepted', 'Accepted', accepted, 'endorsed · 7 days', '/app/abstracts?status=ACCEPTED'), icon: 'check' },
      { ...countKpi('calls', 'Open calls', openCalls, 'accepting abstracts now', '/app/events'), icon: 'calendar' },
    ];
  },
  async MANAGEMENT() {
    const [ms, pr, ab, overdue, articles, views] = await Promise.all([
      prisma.manuscript.findMany({ where: { submittedAt: { gte: since14() } }, select: { submittedAt: true } }),
      prisma.proposal.findMany({ where: { submittedAt: { gte: since14() } }, select: { submittedAt: true } }),
      prisma.abstract.findMany({ where: { submittedAt: { gte: since14() } }, select: { submittedAt: true } }),
      prisma.workflowTask.count({ where: { closedAt: null, dueAt: { lt: new Date() } } }),
      prisma.article.findMany({ where: { createdAt: { gte: since14() } }, select: { createdAt: true } }),
      prisma.articleStat.findMany({ where: { type: 'VIEW', createdAt: { gte: since14() } }, select: { createdAt: true } }),
    ]);
    return [
      { ...trendKpi('submissions', 'All submissions', [...ms, ...pr, ...ab].map((x) => x.submittedAt), 'journal, proposals & abstracts · 7 days', '/app/reports'), icon: 'files' },
      { ...countKpi('overdue', 'Overdue records', overdue, 'across all workflows', '/app/reports', true), icon: 'alert' },
      { ...trendKpi('published', 'Articles published', articles.map((a) => a.createdAt), '7 days', '/app/reports?code=PUBLISHER'), icon: 'book' },
      { ...trendKpi('views', 'Article views', views.map((v) => v.createdAt), 'portal reach · 7 days', '/app/reports?code=PUBLISHER'), icon: 'eye' },
    ];
  },
  async WEB_MANAGER() {
    const [pages, ann, visits, views] = await Promise.all([
      prisma.cmsPage.count(),
      prisma.announcement.findMany({ where: { createdAt: { gte: since14() } }, select: { createdAt: true } }),
      prisma.visitorLog.findMany({ where: { createdAt: { gte: since14() } }, select: { createdAt: true } }),
      prisma.articleStat.findMany({ where: { type: 'VIEW', createdAt: { gte: since14() } }, select: { createdAt: true } }),
    ]);
    return [
      { ...trendKpi('visits', 'Portal visits', visits.map((v) => v.createdAt), '7 days', '/statistics'), icon: 'eye' },
      { ...trendKpi('announcements', 'Announcements', ann.map((a) => a.createdAt), 'posted · 7 days', '/app/admin/cms', true), icon: 'bell' },
      { ...countKpi('pages', 'Website pages', pages, 'managed in Website content', '/app/admin/cms'), icon: 'book' },
      { ...trendKpi('views', 'Article views', views.map((v) => v.createdAt), '7 days', '/statistics'), icon: 'download' },
    ];
  },
};
KPIS.LRAC_MEMBER_SECRETARY = KPIS.MEMBER_SECRETARY;
KPIS.COMMITTEE_MEMBER = KPIS.MEMBER_SECRETARY;
KPIS.ABSTRACT_COMMITTEE = KPIS.ABSTRACT_MANAGER;

async function weekCalendarItems() {
  const weekEnd = new Date(Date.now() + 7 * DAY);
  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const [events, holidays] = await Promise.all([
    prisma.event.findMany({ where: { isPublished: true, OR: [{ closeDate: { gte: new Date(), lte: weekEnd } }, { eventFrom: { gte: new Date(), lte: weekEnd } }] } }),
    prisma.holiday.findMany({ where: { date: { gte: today, lte: weekEnd } } }),
  ]);
  return [
    ...events.flatMap((e) => [
      e.closeDate >= new Date() && e.closeDate <= weekEnd ? { at: e.closeDate, title: 'Abstract deadline', sub: e.title, link: '/app/abstracts', kind: 'deadline' } : null,
      e.eventFrom >= new Date() && e.eventFrom <= weekEnd ? { at: e.eventFrom, title: e.title, sub: e.venue, link: '/app/events', kind: 'event' } : null,
    ]).filter(Boolean),
    ...holidays.map((h) => ({ at: h.date, title: h.name, sub: 'Government holiday', kind: 'holiday' })),
  ];
}

async function teamAvatars(role, userId) {
  if (!STAFF.includes(role)) return [];
  const logins = await prisma.auditLog.findMany({ where: { action: 'LOGIN', userId: { not: null } }, orderBy: { createdAt: 'desc' }, take: 80, select: { userId: true } });
  const ids = [...new Set(logins.map((l) => l.userId))].filter((id) => id !== userId);
  if (!ids.length) return [];
  // colleagues = users holding at least one staff role
  const users = await prisma.user.findMany({ where: { id: { in: ids }, active: true, roles: { some: { role: { code: { in: STAFF } } } } }, select: { id: true, name: true, image: true } });
  return ids.map((id) => users.find((u) => u.id === id)).filter(Boolean).slice(0, 6);
}

/** Glass dashboard payload for any non-admin role. `tasks` = { pending, approaching, overdue } (described). */
async function roleInsights(req, tasks) {
  const role = req.activeRole;
  const pending = tasks.pending.length, approaching = tasks.approaching.length, overdue = tasks.overdue.length;
  const weekEnd = Date.now() + 7 * DAY;
  const dueThisWeek = tasks.pending.filter((t) => t.dueAt && new Date(t.dueAt).getTime() <= weekEnd).length;
  const onTrackPct = pending ? Math.round(((pending - overdue) / pending) * 100) : 100;
  const [kpis, calendar, people] = await Promise.all([
    (KPIS[role] ? KPIS[role](req.user, role) : Promise.resolve([])).catch((e) => { console.error('[insights]', e.message); return []; }),
    weekCalendarItems(),
    teamAvatars(role, req.user.id),
  ]);
  const taskItems = tasks.pending
    .filter((t) => t.dueAt && new Date(t.dueAt).getTime() <= weekEnd)
    .map((t) => ({ at: t.dueAt, title: `${t.code} – ${t.stage}`, sub: t.title, link: t.link, kind: new Date(t.dueAt) < new Date() ? 'overdue' : 'due' }));
  return {
    role, roleLabel: ROLE_LABEL[role] || role,
    hero: {
      badge: `${ROLE_LABEL[role] || role} · ${pending} open item${pending === 1 ? '' : 's'}`,
      title: overdue
        ? { lead: `${overdue} item${overdue === 1 ? '' : 's'} need${overdue === 1 ? 's' : ''} your`, em: 'attention', tail: 'today' }
        : pending
          ? { lead: 'You have', em: `${pending} task${pending === 1 ? '' : 's'}`, tail: 'on your desk' }
          : { lead: "You're all", em: 'caught up', tail: 'this week' },
      text: pending
        ? `${onTrackPct}% of your tasks are on schedule and ${dueThisWeek} fall${dueThisWeek === 1 ? 's' : ''} due this week.`
        : 'Nothing is waiting for you right now. New work will appear here as soon as it is assigned.',
      stats: [[pending, 'pending'], [approaching, 'due soon'], [overdue, 'overdue']],
      ringPct: onTrackPct, ringLabel: 'on track',
    },
    people,
    kpis,
    schedule: [...taskItems, ...calendar].sort((a, b) => new Date(a.at) - new Date(b.at)).slice(0, 6),
  };
}

module.exports = { roleInsights, ROLE_LABEL };
