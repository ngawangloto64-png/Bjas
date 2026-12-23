// Public portal (no login). BR-15: only published articles & accepted-abstract lists are exposed.
const router = require('express').Router();
const path = require('path');
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const config = require('../lib/config');
const { ah, notFound, bad } = require('../lib/errors');

const ipHash = (req) => crypto.createHash('sha256').update(`${req.ip}|${new Date().toDateString()}`).digest('hex').slice(0, 32);
const countryOf = (req) => String(req.headers['cf-ipcountry'] || req.headers['x-country'] || req.headers['x-vercel-ip-country'] || 'Unknown').slice(0, 64);

async function labels(ids) {
  const items = await prisma.masterItem.findMany({ where: { id: { in: [...new Set(ids.filter(Boolean))] } }, select: { id: true, label: true } });
  return (id) => items.find((i) => i.id === id)?.label;
}

function publicArticle(a, lbl) {
  return {
    id: a.id, articleCode: a.articleCode, title: a.title, abstract: a.abstract, keywords: a.keywords, doi: a.doi, pages: a.pages,
    publishedAt: a.publishedAt, views: a.views, downloads: a.downloads, coverImage: a.coverImage,
    authors: (a.authors || []).filter((x) => x.inBrowseList !== false).map(({ name, affiliation, orcid, isCorresponding }) => ({ name, affiliation, orcid, isCorresponding })),
    section: lbl?.(a.sectionId), categories: a.categoryIds.map((id) => lbl?.(id)).filter(Boolean),
    volume: a.volume && { id: a.volume.id, volume: a.volume.volume, issue: a.volume.issue, year: a.volume.year, title: a.volume.title },
    citedByCount: a._count?.citedBy,
    manuscriptCode: a.manuscript?.code,
  };
}

router.post('/visit', ah(async (req, res) => {
  await prisma.visitorLog.create({ data: { country: countryOf(req), path: String(req.body?.path || '/').slice(0, 200), ipHash: ipHash(req) } });
  res.json({ ok: true });
}));

router.get('/home', ah(async (_req, res) => {
  const now = new Date();
  const [current, announcements, events, pages] = await Promise.all([
    prisma.volume.findFirst({ where: { isCurrent: true }, include: { articles: { orderBy: { pages: 'asc' }, include: { _count: { select: { citedBy: true } } } } } }),
    prisma.announcement.findMany({ where: { published: true, publishFrom: { lte: now }, OR: [{ publishTo: null }, { publishTo: { gte: now } }] }, orderBy: { publishFrom: 'desc' }, take: 10 }),
    prisma.event.findMany({ where: { isPublished: true, closeDate: { gte: now } }, orderBy: { closeDate: 'asc' } }),
    prisma.cmsPage.findMany({ where: { published: true }, select: { slug: true, title: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } }),
  ]);
  const lbl = await labels((current?.articles || []).flatMap((a) => [a.sectionId, ...a.categoryIds]));
  const window = await prisma.systemSetting.findUnique({ where: { key: 'manuscriptSubmissionWindow' } });
  res.json({
    currentIssue: current && { ...current, articles: current.articles.map((a) => publicArticle(a, lbl)) },
    announcements, openCalls: events.map((e) => ({ id: e.id, title: e.title, openDate: e.openDate, closeDate: e.closeDate, venue: e.venue, eventFrom: e.eventFrom, isOpen: now >= e.openDate })),
    pages, submissionWindow: window?.value || null,
  });
}));

// Site configuration set by the system administrator (branding, hero texts, book cover…).
// Only `site.*` keys are exposed; the client supplies defaults for anything not set.
router.get('/site', ah(async (_req, res) => {
  const rows = await prisma.systemSetting.findMany({ where: { key: { startsWith: 'site.' } } });
  res.json(Object.fromEntries(rows.map((r) => [r.key.slice(5), r.value])));
}));

// Journal calendar (public): calls, events, submission window, issues, announcements, holidays
router.get('/calendar', ah(async (req, res) => {
  const from = req.query.from ? new Date(req.query.from) : new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  const to = req.query.to ? new Date(req.query.to) : new Date(from.getFullYear(), from.getMonth() + 3, 0);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to - from > 400 * 86400000) throw bad('Invalid date range');
  const inRange = { gte: from, lte: to };
  const [events, announcements, volumes, holidays, windowSetting] = await Promise.all([
    prisma.event.findMany({ where: { isPublished: true, OR: [{ eventFrom: { lte: to }, eventTo: { gte: from } }, { openDate: inRange }, { closeDate: inRange }] } }),
    prisma.announcement.findMany({ where: { published: true, publishFrom: inRange }, select: { id: true, title: true, type: true, publishFrom: true } }),
    prisma.volume.findMany({ where: { isPublished: true, publishedAt: inRange }, select: { id: true, volume: true, issue: true, year: true, publishedAt: true } }),
    prisma.holiday.findMany({ where: { date: inRange } }),
    prisma.systemSetting.findUnique({ where: { key: 'manuscriptSubmissionWindow' } }),
  ]);
  const items = [];
  const add = (date, title, kind, link, end) => { if (date) items.push({ date, end: end || null, title, kind, link: link || null }); };
  for (const e of events) {
    add(e.eventFrom, e.title, 'EVENT', '/abstracts', e.eventTo);
    add(e.openDate, `Call for abstracts opens: ${e.title}`, 'CALL_OPEN', '/announcements');
    add(e.closeDate, `Abstract submission deadline: ${e.title}`, 'DEADLINE', '/announcements');
  }
  for (const a of announcements) add(a.publishFrom, a.title, 'ANNOUNCEMENT', '/announcements');
  for (const v of volumes) add(v.publishedAt, `Published: Vol. ${v.volume}, Issue ${v.issue} (${v.year})`, 'ISSUE', `/issues/${v.id}`);
  for (const h of holidays) add(h.date, h.name, 'HOLIDAY');
  const w = windowSetting?.value;
  if (w?.from && new Date(w.from) >= from && new Date(w.from) <= to) add(new Date(w.from), 'Manuscript submission window opens', 'CALL_OPEN', '/submit');
  if (w?.to && new Date(w.to) >= from && new Date(w.to) <= to) add(new Date(w.to), 'Manuscript submission window closes', 'DEADLINE', '/submit');
  res.json(items.sort((a, b) => new Date(a.date) - new Date(b.date)));
}));

router.get('/pages/:slug', ah(async (req, res) => {
  const p = await prisma.cmsPage.findUnique({ where: { slug: req.params.slug } });
  if (!p || !p.published) throw notFound();
  res.json(p);
}));

router.get('/editorial-team', ah(async (_req, res) => {
  const members = await prisma.editorialMember.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] });
  if (members.length) {
    return res.json(members.map((m) => ({ id: m.id, name: m.name, category: m.category, position: m.position, designation: m.designation, affiliation: m.affiliation, country: m.country, bio: m.bio, image: m.image })));
  }
  // nothing curated yet: fall back to users holding the EIC / Editorial Board role
  const users = await prisma.user.findMany({ where: { active: true, roles: { some: { role: { code: { in: ['EIC', 'EDITORIAL_BOARD'] } } } } }, include: { roles: { include: { role: true } } }, orderBy: { name: 'asc' } });
  res.json(users.map((u) => ({ id: `u${u.id}`, name: u.name, category: u.roles.some((r) => r.role.code === 'EIC') ? 'EDITOR_IN_CHIEF' : 'EDITORIAL_BOARD', affiliation: u.affiliation || u.agency, designation: u.designation, country: u.country, image: u.isPublicProfile ? u.image : null })));
}));

router.get('/announcements', ah(async (_req, res) => {
  const now = new Date();
  res.json(await prisma.announcement.findMany({ where: { published: true, publishFrom: { lte: now } }, orderBy: { publishFrom: 'desc' } }));
}));

router.get('/archive', ah(async (_req, res) => {
  const vols = await prisma.volume.findMany({ where: { isPublished: true }, orderBy: [{ year: 'desc' }, { volume: 'desc' }, { issue: 'desc' }], include: { _count: { select: { articles: true } } } });
  res.json(vols);
}));

router.get('/volumes/:id', ah(async (req, res) => {
  const v = await prisma.volume.findFirst({ where: { OR: [{ id: Number(req.params.id) || -1 }, { urlPath: req.params.id }], isPublished: true }, include: { articles: { orderBy: { pages: 'asc' }, include: { _count: { select: { citedBy: true } } } } } });
  if (!v) throw notFound();
  const lbl = await labels(v.articles.flatMap((a) => [a.sectionId, ...a.categoryIds]));
  res.json({ ...v, articles: v.articles.map((a) => publicArticle(a, lbl)) });
}));

router.get('/search', ah(async (req, res) => {
  const { q, author, title, keyword, code, from, to, year, month, categoryId, sectionId, volumeId, page = 1, pageSize = 20 } = req.query;
  const AND = [{ volume: { isPublished: true } }];
  if (q) AND.push({ OR: [{ title: { contains: q, mode: 'insensitive' } }, { abstract: { contains: q, mode: 'insensitive' } }, { keywords: { has: q } }, { articleCode: { contains: q, mode: 'insensitive' } }, { manuscript: { code: { contains: q, mode: 'insensitive' } } }, { authors: { array_contains: [{ name: q }] } }] });
  if (title) AND.push({ title: { contains: title, mode: 'insensitive' } });
  if (keyword) AND.push({ keywords: { has: keyword } });
  if (code) AND.push({ OR: [{ articleCode: { contains: code, mode: 'insensitive' } }, { manuscript: { code: { contains: code, mode: 'insensitive' } } }] });
  if (from) AND.push({ publishedAt: { gte: new Date(from) } });
  if (to) AND.push({ publishedAt: { lte: new Date(to) } });
  if (year) {
    const y = Number(year);
    const m = month ? Number(month) - 1 : null;
    AND.push({ publishedAt: { gte: new Date(y, m ?? 0, 1), lt: m == null ? new Date(y + 1, 0, 1) : new Date(y, m + 1, 1) } });
  }
  if (categoryId) AND.push({ categoryIds: { has: Number(categoryId) } });
  if (sectionId) AND.push({ sectionId: Number(sectionId) });
  if (volumeId) AND.push({ volumeId: Number(volumeId) });
  let rows = await prisma.article.findMany({ where: { AND }, include: { volume: true, manuscript: { select: { code: true } }, _count: { select: { citedBy: true } } }, orderBy: { publishedAt: 'desc' } });
  // author-name search (JSON array of objects) – partial, case-insensitive
  const an = String(author || '').toLowerCase();
  if (an) rows = rows.filter((a) => (a.authors || []).some((x) => String(x.name).toLowerCase().includes(an)));
  if (q && !rows.length) {
    const all = await prisma.article.findMany({ where: { volume: { isPublished: true } }, include: { volume: true, manuscript: { select: { code: true } }, _count: { select: { citedBy: true } } } });
    rows = all.filter((a) => (a.authors || []).some((x) => String(x.name).toLowerCase().includes(String(q).toLowerCase())));
  }
  const lbl = await labels(rows.flatMap((a) => [a.sectionId, ...a.categoryIds]));
  const start = (Number(page) - 1) * Number(pageSize);
  res.json({ total: rows.length, rows: rows.slice(start, start + Number(pageSize)).map((a) => publicArticle(a, lbl)) });
}));

router.get('/articles/:id', ah(async (req, res) => {
  const id = Number(req.params.id);
  const a = await prisma.article.findFirst({
    where: { id, volume: { isPublished: true } },
    include: {
      volume: true, manuscript: { select: { code: true } }, _count: { select: { citedBy: true } },
      citations: { orderBy: { sortOrder: 'asc' }, include: { citedArticle: { select: { id: true, title: true } } } },
      citedBy: { include: { article: { select: { id: true, title: true, publishedAt: true, authors: true } } } },
    },
  });
  if (!a) throw notFound();
  await prisma.$transaction([
    prisma.article.update({ where: { id }, data: { views: { increment: 1 } } }),
    prisma.articleStat.create({ data: { articleId: id, type: 'VIEW', country: countryOf(req), ipHash: ipHash(req) } }),
  ]);
  const lbl = await labels([a.sectionId, ...a.categoryIds]);
  res.json({
    ...publicArticle({ ...a, views: a.views + 1 }, lbl),
    hasPdf: !!a.pdfPath,
    cited: a.citations.map((c) => ({ id: c.id, text: c.formatted, bjasArticle: c.citedArticle })),
    citedBy: a.citedBy.map((c) => ({ id: c.article.id, title: c.article.title, publishedAt: c.article.publishedAt, authors: (c.article.authors || []).map((x) => x.name) })),
  });
}));

router.get('/articles/:id/download', ah(async (req, res) => {
  const id = Number(req.params.id);
  const a = await prisma.article.findFirst({ where: { id, volume: { isPublished: true } } });
  if (!a?.pdfPath) throw notFound();
  await prisma.$transaction([
    prisma.article.update({ where: { id }, data: { downloads: { increment: 1 } } }),
    prisma.articleStat.create({ data: { articleId: id, type: 'DOWNLOAD', country: countryOf(req), ipHash: ipHash(req) } }),
  ]);
  res.download(path.join(config.uploadDir, a.pdfPath), `${a.articleCode}.pdf`);
}));

router.get('/accepted-abstracts', ah(async (req, res) => {
  const evs = await prisma.event.findMany({ where: { acceptedListPublished: true, ...(req.query.eventId ? { id: Number(req.query.eventId) } : {}) }, include: { abstracts: { where: { status: 'ACCEPTED' }, select: { code: true, title: true, authorInfo: true, coAuthors: true, categoryIds: true } } }, orderBy: { eventFrom: 'desc' } });
  res.json(evs.map((e) => ({ id: e.id, title: e.title, venue: e.venue, eventFrom: e.eventFrom, eventTo: e.eventTo, abstracts: e.abstracts.map((a) => ({ code: a.code, title: a.title, author: a.authorInfo?.name, affiliation: a.authorInfo?.agency, coAuthors: (a.coAuthors || []).map((c) => c.name).filter(Boolean) })) })));
}));

// public statistics (Reports – General Public View)
router.get('/stats', ah(async (_req, res) => {
  const [published, submissions, decided, accepted, views, downloads, citations, mostViewed, mostDownloaded, mostCitedRaw, visitors] = await Promise.all([
    prisma.article.count({ where: { volume: { isPublished: true } } }),
    prisma.manuscript.count({ where: { status: { not: 'DRAFT' } } }),
    prisma.manuscript.count({ where: { status: { in: ['REJECTED', 'ACCEPTED', 'AUTHOR_PROOFREADING', 'COPY_EDITING', 'READY_TO_PUBLISH', 'PUBLISHED'] } } }),
    prisma.manuscript.count({ where: { status: { in: ['ACCEPTED', 'AUTHOR_PROOFREADING', 'COPY_EDITING', 'READY_TO_PUBLISH', 'PUBLISHED'] } } }),
    prisma.article.aggregate({ _sum: { views: true } }),
    prisma.article.aggregate({ _sum: { downloads: true } }),
    prisma.articleCitation.count({ where: { citedArticleId: { not: null } } }),
    prisma.article.findMany({ where: { volume: { isPublished: true } }, orderBy: { views: 'desc' }, take: 5, select: { id: true, title: true, views: true } }),
    prisma.article.findMany({ where: { volume: { isPublished: true } }, orderBy: { downloads: 'desc' }, take: 5, select: { id: true, title: true, downloads: true } }),
    prisma.articleCitation.groupBy({ by: ['citedArticleId'], where: { citedArticleId: { not: null } }, _count: true, orderBy: { _count: { citedArticleId: 'desc' } }, take: 5 }),
    prisma.visitorLog.groupBy({ by: ['country'], _count: true, orderBy: { _count: { country: 'desc' } } }),
  ]);
  const citedArticles = await prisma.article.findMany({ where: { id: { in: mostCitedRaw.map((m) => m.citedArticleId) } }, select: { id: true, title: true } });
  // simple 2-year journal impact factor: citations in year Y to items published in Y-1, Y-2 / items published in Y-1, Y-2
  const y = new Date().getFullYear();
  const items = await prisma.article.findMany({ where: { publishedAt: { gte: new Date(y - 2, 0, 1), lt: new Date(y, 0, 1) } }, select: { id: true } });
  const citing = items.length ? await prisma.articleCitation.count({ where: { citedArticleId: { in: items.map((i) => i.id) }, article: { publishedAt: { gte: new Date(y, 0, 1) } } } }) : 0;
  // aggregate breakdowns for pie charts – counts only, no record-level data (BR-15)
  const [msByStatus, pubArticles] = await Promise.all([
    prisma.manuscript.groupBy({ by: ['status'], where: { status: { not: 'DRAFT' } }, _count: true }),
    prisma.article.findMany({ where: { volume: { isPublished: true } }, select: { sectionId: true, categoryIds: true } }),
  ]);
  const ACCEPTED = ['ACCEPTED', 'AUTHOR_PROOFREADING', 'COPY_EDITING', 'READY_TO_PUBLISH', 'PUBLISHED'];
  const outcome = { Accepted: 0, Rejected: 0, 'Under review': 0, Withdrawn: 0 };
  for (const g of msByStatus) {
    const k = ACCEPTED.includes(g.status) ? 'Accepted' : g.status === 'REJECTED' ? 'Rejected' : g.status === 'WITHDRAWN' ? 'Withdrawn' : 'Under review';
    outcome[k] += g._count;
  }
  const lbl = await labels(pubArticles.flatMap((a) => [a.sectionId, ...a.categoryIds]));
  const tally = (keys) => Object.entries(keys.reduce((m, k) => ({ ...m, [k]: (m[k] || 0) + 1 }), {})).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  res.json({
    submissionOutcome: Object.entries(outcome).filter(([, v]) => v).map(([name, value]) => ({ name, value })),
    articlesByCategory: tally(pubArticles.flatMap((a) => a.categoryIds.map((id) => lbl(id) || 'Uncategorised'))),
    articlesBySection: tally(pubArticles.map((a) => lbl(a.sectionId) || 'Unspecified')),
    published, submissions, acceptanceRate: decided ? Math.round((accepted / decided) * 1000) / 10 : null,
    views: views._sum.views || 0, downloads: downloads._sum.downloads || 0, citations,
    impactFactor: items.length ? Math.round((citing / items.length) * 1000) / 1000 : null,
    mostViewed, mostDownloaded,
    mostCited: mostCitedRaw.map((m) => ({ id: m.citedArticleId, title: citedArticles.find((a) => a.id === m.citedArticleId)?.title, citations: m._count })),
    visitorsByCountry: visitors.map((v) => ({ country: v.country || 'Unknown', visits: v._count })),
  });
}));

router.get('/authors/:id', ah(async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: Number(req.params.id) } });
  if (!u || !u.isPublicProfile || !u.active) throw notFound('Profile not found or private');
  const articles = await prisma.article.findMany({ where: { volume: { isPublished: true }, manuscript: { submitterId: u.id } }, select: { id: true, title: true, publishedAt: true } });
  res.json({ id: u.id, name: u.name, image: u.image, affiliation: u.affiliation || u.agency, country: u.country, highestQualification: u.highestQualification, qualification: u.qualification, orcid: u.orcid, articles });
}));

// public tracking by ID + email (no internal details exposed)
router.get('/track', ah(async (req, res) => {
  const code = String(req.query.code || '').trim().toUpperCase();
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!code || !email) throw bad('Enter the ID and the corresponding email');
  const def = await prisma.workflowState.findMany();
  let rec = null;
  let wf = null;
  if (code.includes('-MS-')) { rec = await prisma.manuscript.findUnique({ where: { code }, include: { contributors: true } }); wf = 'MANUSCRIPT'; if (rec && String(rec.authorInfo?.email).toLowerCase() !== email && !rec.contributors.some((c) => c.email === email)) rec = null; }
  if (rec && wf) {
    const wfDef = await prisma.workflowDefinition.findUnique({ where: { code: wf } });
    const st = def.find((s) => s.workflowId === wfDef.id && s.code === rec.status);
    return res.json({ code: rec.code, title: rec.title, status: st?.publicLabel || rec.status, updatedAt: rec.updatedAt });
  }
  throw notFound('No record found for the given ID and email');
}));

router.get('/uploads/:file', ah(async (req, res) => {
  // only public images (volume covers, article covers, profile pictures, CMS/template images)
  const f = path.basename(req.params.file);
  if (!/\.(png|jpe?g|webp|gif)$/i.test(f)) throw notFound();
  res.sendFile(path.join(config.uploadDir, f));
}));

module.exports = router;
