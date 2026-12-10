// Role-based reports (5.1.8). Every report returns:
//   { summary: [{label,value}], charts: [{id,title,type,data:[{name,value,filter}]}], columns, rows }
// Rows carry the fields used by chart drill-down (filter) and a `link` to the record (BR-8).
// Identity rules (BR-5): reviewer reports never include author fields; author reports never include reviewer fields.
const prisma = require('../lib/prisma');
const { workingDaysBetween } = require('../lib/workingDays');

const MS_ACCEPTED = ['ACCEPTED', 'AUTHOR_PROOFREADING', 'COPY_EDITING', 'READY_TO_PUBLISH', 'PUBLISHED'];

function dateRange(f, field = 'createdAt') {
  const w = {};
  if (f.year) {
    const y = Number(f.year);
    const m = f.month ? Number(f.month) - 1 : null;
    w.gte = new Date(y, m ?? 0, f.date && m != null ? Number(f.date) : 1);
    w.lt = m == null ? new Date(y + 1, 0, 1) : f.date ? new Date(y, m, Number(f.date) + 1) : new Date(y, m + 1, 1);
  }
  if (f.from) w.gte = new Date(f.from);
  if (f.to) w.lte = new Date(`${f.to}T23:59:59`);
  return Object.keys(w).length ? { [field]: w } : {};
}
const count = (rows, key) => Object.entries(rows.reduce((a, r) => { const k = typeof key === 'function' ? key(r) : r[key]; [].concat(k ?? 'Unspecified').forEach((x) => { a[x] = (a[x] || 0) + 1; }); return a; }, {})).map(([name, value]) => ({ name, value }));
const avg = (arr) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);

async function stateLabels(code) {
  const def = await prisma.workflowDefinition.findUnique({ where: { code }, include: { states: true } });
  return (s) => def?.states.find((x) => x.code === s)?.label || s;
}
async function masterLabels() {
  const items = await prisma.masterItem.findMany({ select: { id: true, label: true } });
  const m = new Map(items.map((i) => [i.id, i.label]));
  return (id) => m.get(id) || 'Unspecified';
}
async function userNames(ids) {
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(ids.filter(Boolean))] } }, select: { id: true, name: true } });
  return (id) => users.find((u) => u.id === id)?.name || '—';
}
async function openTasks(entityType, ids) {
  return prisma.workflowTask.findMany({ where: { entityType, entityId: { in: ids }, closedAt: null } });
}
async function tatStats(entityType, ids, stateCodes) {
  const tasks = await prisma.workflowTask.findMany({ where: { entityType, entityId: { in: ids }, state: { in: stateCodes }, closedAt: { not: null } } });
  const tats = await prisma.tatSetting.findMany();
  const out = {};
  for (const st of stateCodes) {
    const ts = tasks.filter((t) => t.state === st);
    const days = [];
    for (const t of ts) days.push(await workingDaysBetween(t.startedAt, t.closedAt));
    const tatKey = ts.find((t) => t.tatKey)?.tatKey;
    out[st] = { average: avg(days), tat: tats.find((x) => x.key === tatKey)?.workingDays ?? null, samples: days.length };
  }
  return out;
}
function textFilter(rows, q, fields) {
  if (!q) return rows;
  const s = String(q).toLowerCase();
  return rows.filter((r) => fields.some((f) => String(r[f] ?? '').toLowerCase().includes(s)));
}

// ── manuscript-centric base rows ─────────────────────────────────────────────
async function manuscriptRows(where, f, { includeAuthor = true } = {}) {
  const ms = await prisma.manuscript.findMany({ where: { status: { not: 'DRAFT' }, ...where, ...dateRange(f, 'submittedAt'), ...(f.status ? { status: f.status } : {}), ...(f.sectionId ? { sectionId: Number(f.sectionId) } : {}), ...(f.categoryId ? { categoryIds: { has: Number(f.categoryId) } } : {}), ...(f.isBhutanese && includeAuthor ? { isBhutanese: f.isBhutanese === 'true' } : {}) }, include: { reviews: true, contributors: true } });
  const [sl, ml, tasks] = await Promise.all([stateLabels('MANUSCRIPT'), masterLabels(), openTasks('MANUSCRIPT', ms.map((m) => m.id))]);
  const now = new Date();
  return ms.map((m) => {
    const task = tasks.find((t) => t.entityId === m.id);
    return {
      id: m.id, code: m.code, title: m.title, status: sl(m.status), statusCode: m.status, section: ml(m.sectionId), categories: m.categoryIds.map(ml),
      ...(includeAuthor ? { author: m.authorInfo?.name, authors: [m.authorInfo?.name, ...m.contributors.map((c) => c.name)].join(', '), bhutanese: m.isBhutanese ? 'Yes' : 'No' } : {}),
      submittedAt: m.submittedAt, rounds: m.round, revisionType: m.revisionType, rejectionStage: m.rejectionStage, rejectionReason: m.rejectionReasonId ? ml(m.rejectionReasonId) : null,
      dueAt: task?.dueAt || null, overdue: !!(task?.dueAt && task.dueAt < now) ? 'Yes' : 'No', _raw: m,
      link: `/app/manuscripts/${m.id}`,
    };
  });
}

const REPORTS = {
  // ── Individual (author/researcher) ─────────────────────────────────────────
  INDIVIDUAL: {
    name: 'My submissions report', roles: ['*'],
    async build(req, f) {
      const u = req.user;
      const email = u.email.toLowerCase();
      const own = { OR: [{ submitterId: u.id }, { authorInfo: { path: ['email'], equals: email } }, { contributors: { some: { email } } }] };
      const [ms, props, abs, articles] = await Promise.all([
        manuscriptRows(own, f),
        prisma.proposal.findMany({ where: { submitterId: u.id, status: { not: 'DRAFT' }, ...dateRange(f), ...(f.categoryId ? { thematicAreaIds: { has: Number(f.categoryId) } } : {}) } }),
        prisma.abstract.findMany({ where: { submitterId: u.id, status: { not: 'DRAFT' }, ...dateRange(f), ...(f.categoryId ? { categoryIds: { has: Number(f.categoryId) } } : {}) } }),
        prisma.article.findMany({ where: { manuscript: { submitterId: u.id } }, select: { id: true, title: true, views: true, downloads: true } }),
      ]);
      const [psl, asl] = await Promise.all([stateLabels('PROPOSAL'), stateLabels('ABSTRACT')]);
      const rows = [
        ...ms.map((r) => ({ type: 'Manuscript', code: r.code, title: r.title, status: r.status, statusCode: r.statusCode, date: r.submittedAt, link: r.link })),
        ...props.map((p) => ({ type: 'Research proposal', code: p.code, title: p.title, status: psl(p.status), statusCode: p.status, date: p.submittedAt, link: `/app/proposals/${p.id}` })),
        ...abs.map((a) => ({ type: 'Abstract', code: a.code, title: a.title, status: asl(a.status), statusCode: a.status, date: a.submittedAt, link: `/app/abstracts/${a.id}` })),
      ].filter((r) => !f.status || r.statusCode === f.status);
      const filtered = textFilter(rows, f.q, ['code', 'title']);
      return {
        summary: [
          { label: 'Manuscripts submitted', value: ms.length },
          { label: 'Under review', value: ms.filter((m) => ['UNDER_REVIEW', 'EDITOR_DECISION', 'REVISION_SUBMITTED'].includes(m.statusCode)).length },
          { label: 'Accepted', value: ms.filter((m) => MS_ACCEPTED.includes(m.statusCode)).length },
          { label: 'Rejected', value: ms.filter((m) => m.statusCode === 'REJECTED').length },
          { label: 'Published', value: ms.filter((m) => m.statusCode === 'PUBLISHED').length },
          { label: 'Proposals approved', value: props.filter((p) => p.status === 'APPROVED').length },
          { label: 'Proposals rejected', value: props.filter((p) => p.status === 'REJECTED').length },
          { label: 'Proposals returned for revision', value: props.filter((p) => ['RETURNED', 'REVISION_REQUIRED'].includes(p.status)).length },
          { label: 'Abstracts accepted', value: abs.filter((a) => a.status === 'ACCEPTED').length },
          { label: 'Abstracts rejected', value: abs.filter((a) => a.status === 'REJECTED').length },
          { label: 'Article views', value: articles.reduce((s, a) => s + a.views, 0) },
          { label: 'Article downloads', value: articles.reduce((s, a) => s + a.downloads, 0) },
        ],
        charts: [
          { id: 'byType', title: 'Submissions by type', type: 'pie', data: count(filtered, 'type').map((d) => ({ ...d, filter: { type: d.name } })) },
          { id: 'byStatus', title: 'Submissions by status', type: 'bar', data: count(filtered, 'status').map((d) => ({ ...d, filter: { status: d.name } })) },
          { id: 'articleReach', title: 'Views & downloads of my articles', type: 'bar', series: ['views', 'downloads'], data: articles.map((a) => ({ name: a.title.slice(0, 40), views: a.views, downloads: a.downloads })) },
        ],
        columns: [{ key: 'type', label: 'Type' }, { key: 'code', label: 'ID' }, { key: 'title', label: 'Title' }, { key: 'status', label: 'Current stage' }, { key: 'date', label: 'Submitted', type: 'date' }],
        rows: filtered,
      };
    },
  },

  // ── Editor-in-Chief ────────────────────────────────────────────────────────
  EIC: {
    name: 'Editor-in-Chief journal report', roles: ['EIC', 'MANAGEMENT', 'SYSTEM_ADMIN'],
    async build(req, f) {
      let rows = await manuscriptRows(f.reviewerId ? { reviews: { some: { reviewerId: Number(f.reviewerId) } } } : {}, f);
      rows = textFilter(rows, f.q, ['code', 'title', 'authors']);
      const ids = rows.map((r) => r.id);
      const reviews = rows.flatMap((r) => r._raw.reviews);
      const rn = await userNames(reviews.map((r) => r.reviewerId));
      const byReviewer = {};
      for (const r of reviews.filter((x) => x.status !== 'CANCELLED')) {
        const k = rn(r.reviewerId);
        byReviewer[k] ||= { name: k, assigned: 0, completed: 0, pending: 0 };
        byReviewer[k].assigned += 1;
        byReviewer[k][r.status === 'SUBMITTED' ? 'completed' : 'pending'] += 1;
      }
      const tat = await tatStats('MANUSCRIPT', ids, ['SUBMITTED', 'EDITOR_DECISION', 'REVISION_SUBMITTED']);
      const reviewTat = await tatStats('REVIEW', reviews.map((r) => r.id), ['REVIEW']);
      const st = (codes) => rows.filter((r) => [].concat(codes).includes(r.statusCode)).length;
      return {
        summary: [
          { label: 'Submitted', value: rows.length },
          { label: 'Accepted', value: st(MS_ACCEPTED) },
          { label: 'Rejected at screening', value: rows.filter((r) => r.rejectionStage === 'SCREENING').length },
          { label: 'Rejected after review', value: rows.filter((r) => r.rejectionStage === 'REVIEW').length },
          { label: 'Accepted with major revision', value: rows.filter((r) => r.revisionType === 'MAJOR' || r._raw.reviews.some((x) => x.recommendation === 'MAJOR')).length },
          { label: 'Accepted with minor revision', value: rows.filter((r) => r.revisionType === 'MINOR' || r._raw.reviews.some((x) => x.recommendation === 'MINOR')).length },
          { label: 'Pending initial screening', value: st('SUBMITTED') },
          { label: 'Under review', value: st('UNDER_REVIEW') },
          { label: 'Pending decision', value: st(['EDITOR_DECISION', 'REVISION_SUBMITTED']) },
          { label: 'Pending with author', value: st(['REVISION_REQUIRED', 'AUTHOR_PROOFREADING']) },
          { label: 'Pending author publication decision', value: st('AUTHOR_PROOFREADING') },
          { label: 'Overdue (TAT)', value: rows.filter((r) => r.overdue === 'Yes').length },
          { label: 'Avg. days – initial screening', value: tat.SUBMITTED.average ?? '—', hint: tat.SUBMITTED.tat ? `TAT ${tat.SUBMITTED.tat}` : undefined },
          { label: 'Avg. days – peer review', value: reviewTat.REVIEW.average ?? '—', hint: reviewTat.REVIEW.tat ? `TAT ${reviewTat.REVIEW.tat}` : undefined },
          { label: 'Avg. days – editorial review', value: avg([tat.EDITOR_DECISION.average, tat.REVISION_SUBMITTED.average].filter((x) => x != null)) ?? '—', hint: tat.EDITOR_DECISION.tat ? `TAT ${tat.EDITOR_DECISION.tat}` : undefined },
        ],
        charts: [
          { id: 'status', title: 'Manuscripts by status', type: 'bar', data: count(rows, 'status').map((d) => ({ ...d, filter: { status: d.name } })) },
          { id: 'category', title: 'Manuscripts by category', type: 'pie', data: count(rows, 'categories').map((d) => ({ ...d, filter: { categories: d.name } })) },
          { id: 'reviewers', title: 'Reviewer workload', type: 'bar', series: ['completed', 'pending'], stacked: true, data: Object.values(byReviewer) },
          { id: 'rejections', title: 'Rejection reasons', type: 'bar', data: count(rows.filter((r) => r.rejectionReason), 'rejectionReason').map((d) => ({ ...d, filter: { rejectionReason: d.name } })) },
          { id: 'tat', title: 'Average working days vs TAT', type: 'bar', series: ['average', 'tat'], data: [
            { name: 'Initial screening', average: tat.SUBMITTED.average || 0, tat: tat.SUBMITTED.tat || 0 },
            { name: 'Peer review', average: reviewTat.REVIEW.average || 0, tat: reviewTat.REVIEW.tat || 0 },
            { name: 'Editorial review', average: tat.EDITOR_DECISION.average || 0, tat: tat.EDITOR_DECISION.tat || 0 },
          ] },
          { id: 'origin', title: 'Bhutanese vs international', type: 'pie', data: count(rows, 'bhutanese').map((d) => ({ name: d.name === 'Yes' ? 'Bhutanese' : 'International', value: d.value, filter: { bhutanese: d.name } })) },
        ],
        columns: [{ key: 'code', label: 'Manuscript ID' }, { key: 'title', label: 'Title' }, { key: 'author', label: 'Corresponding author' }, { key: 'section', label: 'Section' }, { key: 'status', label: 'Status' }, { key: 'rounds', label: 'Revision cycles' }, { key: 'submittedAt', label: 'Submitted', type: 'date' }, { key: 'dueAt', label: 'Due', type: 'date' }, { key: 'overdue', label: 'Overdue' }],
        rows: rows.map(({ _raw, ...r }) => r),
      };
    },
  },

  // ── Reviewer (no author identity anywhere) ─────────────────────────────────
  REVIEWER: {
    name: 'Reviewer report', roles: ['REVIEWER'],
    async build(req, f) {
      const ras = await prisma.reviewAssignment.findMany({ where: { reviewerId: req.user.id, status: { not: 'CANCELLED' }, ...dateRange(f), ...(f.categoryId ? { manuscript: { categoryIds: { has: Number(f.categoryId) } } } : {}) }, include: { manuscript: { select: { id: true, code: true, title: true, categoryIds: true } } } });
      const ml = await masterLabels();
      const tats = await prisma.workflowTask.findMany({ where: { entityType: 'REVIEW', entityId: { in: ras.map((r) => r.id) } } });
      let rows = ras.map((r) => {
        const t = tats.find((x) => x.entityId === r.id);
        const within = r.submittedAt && t?.dueAt ? (r.submittedAt <= t.dueAt ? 'Within TAT' : 'Beyond TAT') : r.status === 'ASSIGNED' ? (t?.dueAt && t.dueAt < new Date() ? 'Overdue' : 'Pending') : '—';
        return { id: r.id, code: r.manuscript.code, title: r.manuscript.title, category: r.manuscript.categoryIds.map(ml).join(', '), round: r.round, status: r.status === 'SUBMITTED' ? 'Reviewed' : 'Pending', recommendation: r.recommendation || '—', dueAt: r.dueAt, submittedAt: r.submittedAt, tat: within, link: `/app/reviews/${r.id}` };
      });
      if (f.status) rows = rows.filter((r) => r.status === f.status);
      rows = textFilter(rows, f.q, ['code', 'title']);
      return {
        summary: [
          { label: 'Assigned', value: rows.length }, { label: 'Reviewed', value: rows.filter((r) => r.status === 'Reviewed').length }, { label: 'Pending', value: rows.filter((r) => r.status === 'Pending').length },
          { label: 'Within TAT', value: rows.filter((r) => r.tat === 'Within TAT').length }, { label: 'Beyond TAT', value: rows.filter((r) => r.tat === 'Beyond TAT').length },
        ],
        charts: [
          { id: 'rec', title: 'Recommendations given', type: 'pie', data: count(rows.filter((r) => r.recommendation !== '—'), 'recommendation').map((d) => ({ ...d, filter: { recommendation: d.name } })) },
          { id: 'tat', title: 'Timeliness', type: 'bar', data: count(rows, 'tat').map((d) => ({ ...d, filter: { tat: d.name } })) },
        ],
        columns: [{ key: 'code', label: 'Manuscript ID' }, { key: 'title', label: 'Title' }, { key: 'category', label: 'Category' }, { key: 'round', label: 'Round' }, { key: 'status', label: 'Status' }, { key: 'recommendation', label: 'Recommendation' }, { key: 'dueAt', label: 'Due', type: 'date' }, { key: 'tat', label: 'TAT' }],
        rows,
      };
    },
  },

  COPY_EDITOR: {
    name: 'Copy editor report', roles: ['COPY_EDITOR'],
    async build(req, f) {
      let rows = await manuscriptRows({ copyEditorIds: { has: req.user.id }, status: { in: ['COPY_EDITING', 'READY_TO_PUBLISH', 'PUBLISHED'] } }, f, { includeAuthor: false });
      rows = textFilter(rows, f.q, ['code', 'title']).map(({ _raw, ...r }) => ({ ...r, stage: r.statusCode === 'COPY_EDITING' ? 'Pending' : 'Completed' }));
      return {
        summary: [{ label: 'Received', value: rows.length }, { label: 'Completed', value: rows.filter((r) => r.stage === 'Completed').length }, { label: 'Pending', value: rows.filter((r) => r.stage === 'Pending').length }, { label: 'Overdue', value: rows.filter((r) => r.overdue === 'Yes' && r.stage === 'Pending').length }],
        charts: [{ id: 'stage', title: 'Copy editing progress', type: 'pie', data: count(rows, 'stage').map((d) => ({ ...d, filter: { stage: d.name } })) }],
        columns: [{ key: 'code', label: 'Manuscript ID' }, { key: 'title', label: 'Title' }, { key: 'stage', label: 'Stage' }, { key: 'dueAt', label: 'Due', type: 'date' }, { key: 'overdue', label: 'Overdue' }],
        rows,
      };
    },
  },

  PUBLISHER: {
    name: 'Publisher report', roles: ['PUBLISHER', 'MANAGEMENT', 'SYSTEM_ADMIN'],
    async build(req, f) {
      const ml = await masterLabels();
      const where = { ...(f.volumeId ? { volumeId: Number(f.volumeId) } : {}), ...(f.year ? { volume: { year: Number(f.year) } } : {}), ...(f.sectionId ? { sectionId: Number(f.sectionId) } : {}), ...(f.categoryId ? { categoryIds: { has: Number(f.categoryId) } } : {}) };
      const [articles, ready] = await Promise.all([
        prisma.article.findMany({ where, include: { volume: true, manuscript: { select: { code: true } } } }),
        prisma.manuscript.findMany({ where: { status: 'READY_TO_PUBLISH' }, select: { id: true, code: true, title: true } }),
      ]);
      let rows = articles.map((a) => ({ id: a.id, code: a.articleCode, manuscriptCode: a.manuscript?.code || '—', title: a.title, volume: `Vol ${a.volume.volume} Issue ${a.volume.issue} (${a.volume.year})`, section: ml(a.sectionId), doi: a.doi || 'Not recorded', views: a.views, downloads: a.downloads, publishedAt: a.publishedAt, link: `/articles/${a.id}` }));
      rows = textFilter(rows, f.q, ['code', 'manuscriptCode', 'title']);
      return {
        summary: [{ label: 'Articles published', value: rows.length }, { label: 'Ready to publish (not linked)', value: ready.length }, { label: 'Without DOI', value: rows.filter((r) => r.doi === 'Not recorded').length }, { label: 'Total views', value: rows.reduce((s, r) => s + r.views, 0) }, { label: 'Total downloads', value: rows.reduce((s, r) => s + r.downloads, 0) }],
        charts: [
          { id: 'byVolume', title: 'Articles by volume & issue', type: 'bar', data: count(rows, 'volume').map((d) => ({ ...d, filter: { volume: d.name } })) },
          { id: 'reach', title: 'Views & downloads per article', type: 'bar', series: ['views', 'downloads'], data: rows.slice(0, 20).map((r) => ({ name: r.code, views: r.views, downloads: r.downloads })) },
          { id: 'doi', title: 'DOI status', type: 'pie', data: count(rows.map((r) => ({ d: r.doi === 'Not recorded' ? 'Without DOI' : 'With DOI' })), 'd') },
        ],
        columns: [{ key: 'code', label: 'Article ID' }, { key: 'manuscriptCode', label: 'Manuscript ID' }, { key: 'title', label: 'Title' }, { key: 'volume', label: 'Volume/Issue' }, { key: 'doi', label: 'DOI' }, { key: 'views', label: 'Views' }, { key: 'downloads', label: 'Downloads' }],
        rows,
        extra: { readyToPublish: ready },
      };
    },
  },

  EDITORIAL_BOARD: {
    name: 'Editorial Board report', roles: ['EDITORIAL_BOARD'],
    async build(req, f) {
      const notes = await prisma.notification.findMany({ where: { userId: req.user.id, link: { startsWith: '/app/manuscripts/' } }, select: { link: true } });
      const notifiedIds = [...new Set(notes.map((n) => Number(n.link.split('/').pop())))];
      let rows = await manuscriptRows({ OR: [{ id: { in: notifiedIds } }, { handlingEditorId: req.user.id }] }, f);
      rows = textFilter(rows, f.q, ['code', 'title']).map(({ _raw, ...r }) => ({ ...r, pendingAction: _raw.handlingEditorId === req.user.id && ['SUBMITTED', 'EDITOR_DECISION', 'REVISION_SUBMITTED', 'ACCEPTED'].includes(_raw.status) ? 'Yes' : 'No' }));
      return {
        summary: [{ label: 'Notified', value: rows.length }, { label: 'Pending my action', value: rows.filter((r) => r.pendingAction === 'Yes').length }, { label: 'Accepted', value: rows.filter((r) => MS_ACCEPTED.includes(r.statusCode)).length }, { label: 'Rejected', value: rows.filter((r) => r.statusCode === 'REJECTED').length }],
        charts: [{ id: 'status', title: 'By status', type: 'bar', data: count(rows, 'status').map((d) => ({ ...d, filter: { status: d.name } })) }],
        columns: [{ key: 'code', label: 'Manuscript ID' }, { key: 'title', label: 'Title' }, { key: 'section', label: 'Section' }, { key: 'status', label: 'Status' }, { key: 'pendingAction', label: 'Pending my action' }],
        rows,
      };
    },
  },

  // ── Research proposals ─────────────────────────────────────────────────────
  PROPOSALS: {
    name: 'Research proposal report', roles: ['MEMBER_SECRETARY', 'LRAC_MEMBER_SECRETARY', 'COMMITTEE_MEMBER', 'MANAGEMENT', 'SYSTEM_ADMIN'],
    async build(req, f) {
      const scope = req.activeRole === 'COMMITTEE_MEMBER' ? { committee: { some: { userId: req.user.id, ...(f.committeeRole ? { role: f.committeeRole } : {}) } } } : req.activeRole === 'LRAC_MEMBER_SECRETARY' ? { type: 'EXTERNAL' } : {};
      const ps = await prisma.proposal.findMany({ where: { status: { not: 'DRAFT' }, ...scope, ...dateRange(f, 'submittedAt'), ...(f.type ? { type: f.type } : {}), ...(f.categoryId ? { thematicAreaIds: { has: Number(f.categoryId) } } : {}), ...(f.status ? { status: f.status } : {}) }, include: { committee: true, files: true } });
      const [sl, ml, tasks] = await Promise.all([stateLabels('PROPOSAL'), masterLabels(), openTasks('PROPOSAL', ps.map((p) => p.id))]);
      const now = new Date();
      let rows = ps.map((p) => {
        const t = tasks.find((x) => x.entityId === p.id);
        const fundingTypes = (p.funding || []).map((x) => ml(x.fundingTypeId));
        const kinds = new Set(p.files.map((x) => x.kind));
        return {
          id: p.id, code: p.code, title: p.title, researcher: p.researcher?.name, agency: p.researcher?.agency || '—', type: p.type === 'EXTERNAL' ? 'External' : 'Internal', status: sl(p.status), statusCode: p.status,
          thematicArea: p.thematicAreaIds.map(ml), funding: fundingTypes.length ? fundingTypes : ['None'], totalFunding: p.totalFunding,
          animals: p.ethicsTypes.includes('ANIMAL') ? (p.form3 ? 'Yes – Form 3 received' : 'Yes – Form 3 missing') : 'No',
          human: p.ethicsTypes.includes('HUMAN') ? (kinds.has('HUMAN_CLEARANCE') ? 'Yes – clearance received' : 'Yes – clearance missing') : 'No',
          mta: p.materialTransfer ? (kinds.has('MTA') ? 'Yes – MTA received' : 'Yes – MTA missing') : 'No', ai: p.aiUsed ? `Yes (${p.aiPercent ?? '?'}%)` : 'No',
          periodFrom: p.periodFrom, periodTo: p.periodTo, submittedAt: p.submittedAt, dueAt: t?.dueAt, overdue: t?.dueAt && t.dueAt < now ? 'Yes' : 'No', link: `/app/proposals/${p.id}`, _committee: p.committee,
        };
      });
      if (f.agency) rows = rows.filter((r) => String(r.agency).toLowerCase().includes(String(f.agency).toLowerCase()));
      if (f.fundingTypeId) rows = rows.filter((r) => r.funding.includes(ml(Number(f.fundingTypeId))));
      rows = textFilter(rows, f.q, ['code', 'title', 'researcher']);
      const ids = rows.map((r) => r.id);
      const tat = await tatStats('PROPOSAL', ids, ['SUBMITTED', 'LRTC_REVIEW', 'LRTC_ENDORSEMENT', 'LRAC_SETUP', 'LRAC_REVIEW', 'LRAC_ENDORSEMENT']);
      const un = await userNames(rows.flatMap((r) => r._committee.map((c) => c.userId)));
      const byMember = {};
      for (const r of rows) for (const c of r._committee) {
        const k = `${un(c.userId)} (${c.committee} ${c.role})`;
        byMember[k] ||= { name: k, assigned: 0, completed: 0, pending: 0 };
        byMember[k].assigned += 1;
        byMember[k][['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(r.statusCode) ? 'completed' : 'pending'] += 1;
      }
      const fundingBySource = {};
      const fundingByArea = {};
      for (const p of ps.filter((x) => ids.includes(x.id))) {
        for (const fr of p.funding || []) { const k = ml(fr.fundingTypeId); fundingBySource[k] = (fundingBySource[k] || 0) + Number(fr.amount || 0); }
        for (const a of p.thematicAreaIds) fundingByArea[ml(a)] = (fundingByArea[ml(a)] || 0) + p.totalFunding;
      }
      const sc = (codes) => rows.filter((r) => [].concat(codes).includes(r.statusCode)).length;
      return {
        summary: [
          { label: 'Submitted', value: rows.length }, { label: 'Approved', value: sc('APPROVED') }, { label: 'Rejected', value: sc('REJECTED') },
          { label: 'Accepted with revision', value: rows.filter((r) => ['REVISION_REQUIRED', 'RETURNED'].includes(r.statusCode)).length },
          { label: 'Pending initial review', value: sc('SUBMITTED') }, { label: 'With committee', value: sc(['LRTC_REVIEW', 'LRAC_SETUP', 'LRAC_REVIEW']) },
          { label: 'Pending endorsement', value: sc(['LRTC_ENDORSEMENT', 'LRAC_ENDORSEMENT']) }, { label: 'Overdue (TAT)', value: rows.filter((r) => r.overdue === 'Yes').length },
          { label: 'Involving animals', value: rows.filter((r) => r.animals !== 'No').length }, { label: 'Human participants', value: rows.filter((r) => r.human !== 'No').length },
          { label: 'Material transfer', value: rows.filter((r) => r.mta !== 'No').length }, { label: 'AI used', value: rows.filter((r) => r.ai !== 'No').length },
          { label: 'Total funding', value: rows.reduce((s, r) => s + r.totalFunding, 0).toLocaleString() },
        ],
        charts: [
          { id: 'status', title: 'Proposals by status', type: 'bar', data: count(rows, 'status').map((d) => ({ ...d, filter: { status: d.name } })) },
          { id: 'type', title: 'Internal vs external', type: 'pie', data: count(rows, 'type').map((d) => ({ ...d, filter: { type: d.name } })) },
          { id: 'area', title: 'By thematic area', type: 'bar', data: count(rows, 'thematicArea').map((d) => ({ ...d, filter: { thematicArea: d.name } })) },
          { id: 'fundSource', title: 'Funding by source', type: 'pie', data: Object.entries(fundingBySource).map(([name, value]) => ({ name, value })) },
          { id: 'fundArea', title: 'Funding by thematic area', type: 'bar', data: Object.entries(fundingByArea).map(([name, value]) => ({ name, value })) },
          { id: 'members', title: 'Committee member workload', type: 'bar', series: ['completed', 'pending'], stacked: true, data: Object.values(byMember) },
          { id: 'stageDays', title: 'Average working days per committee stage', type: 'bar', series: ['average', 'tat'], data: Object.entries(tat).map(([k, v]) => ({ name: sl(k), average: v.average || 0, tat: v.tat || 0 })) },
        ],
        columns: [{ key: 'code', label: 'Proposal ID' }, { key: 'title', label: 'Research title' }, { key: 'researcher', label: 'Researcher' }, { key: 'agency', label: 'Agency' }, { key: 'type', label: 'Type' }, { key: 'status', label: 'Status' }, { key: 'totalFunding', label: 'Total funding' }, { key: 'animals', label: 'Animal ethics' }, { key: 'human', label: 'Human ethics' }, { key: 'mta', label: 'MTA' }, { key: 'ai', label: 'AI' }, { key: 'periodFrom', label: 'From', type: 'date' }, { key: 'periodTo', label: 'To', type: 'date' }, { key: 'overdue', label: 'Overdue' }],
        rows: rows.map(({ _committee, ...r }) => r),
      };
    },
  },

  // ── Abstracts ──────────────────────────────────────────────────────────────
  ABSTRACTS: {
    name: 'Abstract report', roles: ['ABSTRACT_MANAGER', 'ABSTRACT_COMMITTEE', 'MANAGEMENT', 'SYSTEM_ADMIN'],
    async build(req, f) {
      const scope = req.activeRole === 'ABSTRACT_COMMITTEE' ? { committee: { some: { userId: req.user.id } } } : {};
      const abs = await prisma.abstract.findMany({ where: { status: { not: 'DRAFT' }, ...scope, ...dateRange(f, 'submittedAt'), ...(f.eventId ? { eventId: Number(f.eventId) } : {}), ...(f.categoryId ? { categoryIds: { has: Number(f.categoryId) } } : {}), ...(f.status ? { status: f.status } : {}) }, include: { event: true, committee: true } });
      const [sl, ml, tasks] = await Promise.all([stateLabels('ABSTRACT'), masterLabels(), openTasks('ABSTRACT', abs.map((a) => a.id))]);
      const hist = await prisma.workflowHistory.findMany({ where: { entityType: 'ABSTRACT', entityId: { in: abs.map((a) => a.id) }, action: 'REJECT_SCREENING' } });
      const now = new Date();
      let rows = abs.map((a) => {
        const t = tasks.find((x) => x.entityId === a.id);
        return { id: a.id, code: a.code, title: a.title, author: a.authorInfo?.name, event: a.event.title, category: a.categoryIds.map(ml), status: sl(a.status), statusCode: a.status, rejectedAt: a.status === 'REJECTED' ? (hist.some((h) => h.entityId === a.id) ? 'Initial screening' : 'After review') : '—', submittedAt: a.submittedAt, dueAt: t?.dueAt, overdue: t?.dueAt && t.dueAt < now ? 'Yes' : 'No', link: `/app/abstracts/${a.id}`, _committee: a.committee };
      });
      rows = textFilter(rows, f.q, ['code', 'title', 'author']);
      const un = await userNames(rows.flatMap((r) => r._committee.map((c) => c.userId)));
      const byMember = {};
      for (const r of rows) for (const c of r._committee) {
        const k = `${un(c.userId)} (${c.role})`;
        byMember[k] ||= { name: k, completed: 0, pending: 0 };
        byMember[k][['ACCEPTED', 'REJECTED'].includes(r.statusCode) ? 'completed' : 'pending'] += 1;
      }
      const sc = (codes) => rows.filter((r) => [].concat(codes).includes(r.statusCode)).length;
      return {
        summary: [
          { label: 'Received', value: rows.length }, { label: 'Accepted', value: sc('ACCEPTED') }, { label: 'Rejected', value: sc('REJECTED') }, { label: 'Pending', value: sc(['SUBMITTED', 'COMMITTEE_REVIEW', 'CHAIR_ENDORSEMENT']) },
          { label: 'Rejected at screening', value: rows.filter((r) => r.rejectedAt === 'Initial screening').length }, { label: 'Rejected after review', value: rows.filter((r) => r.rejectedAt === 'After review').length },
          { label: 'Pending chair endorsement', value: sc('CHAIR_ENDORSEMENT') }, { label: 'Overdue', value: rows.filter((r) => r.overdue === 'Yes').length },
        ],
        charts: [
          { id: 'event', title: 'Abstracts by event & status', type: 'bar', series: ['Accepted', 'Rejected', 'Pending'], stacked: true, data: Object.values(rows.reduce((acc, r) => { acc[r.event] ||= { name: r.event, Accepted: 0, Rejected: 0, Pending: 0 }; acc[r.event][r.statusCode === 'ACCEPTED' ? 'Accepted' : r.statusCode === 'REJECTED' ? 'Rejected' : 'Pending'] += 1; return acc; }, {})) },
          { id: 'category', title: 'By category', type: 'pie', data: count(rows, 'category').map((d) => ({ ...d, filter: { category: d.name } })) },
          { id: 'members', title: 'Committee workload', type: 'bar', series: ['completed', 'pending'], stacked: true, data: Object.values(byMember) },
        ],
        columns: [{ key: 'code', label: 'Abstract ID' }, { key: 'title', label: 'Title' }, { key: 'author', label: 'Author' }, { key: 'event', label: 'Event' }, { key: 'status', label: 'Status' }, { key: 'rejectedAt', label: 'Rejected at' }, { key: 'dueAt', label: 'Due', type: 'date' }, { key: 'overdue', label: 'Overdue' }],
        rows: rows.map(({ _committee, ...r }) => r),
      };
    },
  },
};

function reportsForRole(role) {
  return Object.entries(REPORTS).filter(([, r]) => r.roles.includes('*') || r.roles.includes(role) || role === 'MANAGEMENT').map(([code, r]) => ({ code, name: r.name }));
}

async function runReport(code, req, filters) {
  const r = REPORTS[code];
  if (!r) return null;
  if (!(r.roles.includes('*') || r.roles.includes(req.activeRole) || req.activeRole === 'MANAGEMENT')) return 'FORBIDDEN';
  const data = await r.build(req, filters || {});
  return { code, name: r.name, generatedAt: new Date(), generatedBy: req.user.name, role: req.activeRole, filters, ...data };
}

module.exports = { REPORTS, reportsForRole, runReport };
