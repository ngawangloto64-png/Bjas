// Publisher – volumes/issues, article publishing, citations & "cited by"
const router = require('express').Router();
const path = require('path');
const prisma = require('../lib/prisma');
const { ah, bad, notFound } = require('../lib/errors');
const { audit } = require('../lib/audit');
const { uploader } = require('../lib/upload');
const { notifyUser } = require('../lib/notify');
const { requireRole } = require('../middleware/auth');
const engine = require('../workflow/engine');

const PUB = ['PUBLISHER', 'SYSTEM_ADMIN'];
const upload = uploader({ kinds: ['pdf', 'image'], maxMb: 50 });

// optional "read online" link for a whole issue: must be an absolute http(s) URL
function readUrlOf(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  let u;
  try { u = new URL(s); } catch { throw bad('Read online link must be a full web address starting with https://'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw bad('Read online link must start with http:// or https://');
  if (s.length > 1000) throw bad('Read online link is too long');
  return u.toString();
}

// ── volumes ──────────────────────────────────────────────────────────────────
router.get('/volumes', requireRole(...PUB, 'EIC', 'MANAGEMENT'), ah(async (_req, res) => {
  const rows = await prisma.volume.findMany({ orderBy: [{ year: 'desc' }, { volume: 'desc' }, { issue: 'desc' }], include: { _count: { select: { articles: true } } } });
  res.json(rows);
}));

router.post('/volumes', requireRole(...PUB), upload.single('coverImage'), ah(async (req, res) => {
  const b = req.body;
  if (!b.volume || !b.issue || !b.year || !b.title || !b.description) throw bad('Volume, issue, year, title and description are required');
  if (!req.file) throw bad('Cover image is required');
  const v = await prisma.volume.create({ data: { volume: String(b.volume), issue: String(b.issue), year: Number(b.year), title: b.title, description: b.description, urlPath: b.urlPath || null, readUrl: readUrlOf(b.readUrl), coverImage: path.basename(req.file.path) } });
  await audit(req, 'VOLUME_CREATE', { entityType: 'VOLUME', entityId: v.id, after: v });
  res.status(201).json(v);
}));

router.put('/volumes/:id', requireRole(...PUB), upload.single('coverImage'), ah(async (req, res) => {
  const b = req.body;
  const v = await prisma.volume.update({ where: { id: Number(req.params.id) }, data: { volume: b.volume, issue: b.issue, year: b.year ? Number(b.year) : undefined, title: b.title, description: b.description, urlPath: b.urlPath || null, ...(b.readUrl !== undefined ? { readUrl: readUrlOf(b.readUrl) } : {}), ...(req.file ? { coverImage: path.basename(req.file.path) } : {}) } });
  await audit(req, 'VOLUME_UPDATE', { entityType: 'VOLUME', entityId: v.id });
  res.json(v);
}));

// Publishing an issue makes it "Current"; the previous current issue moves to the archive (Portal BR #3)
router.post('/volumes/:id/publish', requireRole(...PUB), ah(async (req, res) => {
  const id = Number(req.params.id);
  await prisma.$transaction([
    prisma.volume.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } }),
    prisma.volume.update({ where: { id }, data: { isCurrent: true, isPublished: true, publishedAt: new Date() } }),
  ]);
  await audit(req, 'VOLUME_PUBLISHED', { entityType: 'VOLUME', entityId: id });
  res.json({ ok: true });
}));

// ── manuscripts ready to publish (link by ID or title) ───────────────────────
router.get('/ready', requireRole(...PUB), ah(async (req, res) => {
  const q = req.query.q;
  const rows = await prisma.manuscript.findMany({
    where: { status: 'READY_TO_PUBLISH', ...(req.activeRole === 'PUBLISHER' ? { publisherIds: { has: req.user.id } } : {}), ...(q ? { OR: [{ code: { contains: q, mode: 'insensitive' } }, { title: { contains: q, mode: 'insensitive' } }] } : {}) },
    include: { contributors: true },
  });
  res.json(rows.map((m) => ({ id: m.id, code: m.code, title: m.title, sectionId: m.sectionId, categoryIds: m.categoryIds, keywords: m.keywords, abstract: m.abstract, authorInfo: m.authorInfo, contributors: m.contributors })));
}));

// ── citation formatting & BJAS matching ─────────────────────────────────────
function formatCitation(template, fields) {
  if (!template) return fields.text || '';
  return template.replace(/\{(\w+)\}/g, (_, k) => fields[k] ?? '').replace(/\s+([,.;:])/g, '$1').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();
}
async function findBjasMatch(text) {
  const t = String(text || '');
  const doi = /10\.\d{4,9}\/[^\s"<>]+/i.exec(t)?.[0];
  if (doi) {
    const a = await prisma.article.findFirst({ where: { doi: { equals: doi.replace(/[.,;]$/, ''), mode: 'insensitive' } } });
    if (a) return a;
  }
  const articles = await prisma.article.findMany({ select: { id: true, title: true, articleCode: true, doi: true } });
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const nt = norm(t);
  return articles.find((a) => a.title.length > 15 && nt.includes(norm(a.title))) || null;
}

router.post('/citations/preview', requireRole(...PUB), ah(async (req, res) => {
  const { styleId, fields = {} } = req.body;
  const style = styleId ? await prisma.masterItem.findUnique({ where: { id: Number(styleId) } }) : null;
  const formatted = formatCitation(style?.meta?.template, fields);
  const match = await findBjasMatch(`${formatted} ${fields.title || ''} ${fields.doi || ''}`);
  res.json({ formatted, suggestion: match ? { id: match.id, title: match.title, articleCode: match.articleCode } : null });
}));

// ── articles ─────────────────────────────────────────────────────────────────
router.get('/articles', requireRole(...PUB, 'EIC', 'MANAGEMENT'), ah(async (req, res) => {
  const { volumeId, q, noDoi } = req.query;
  const rows = await prisma.article.findMany({
    where: { ...(volumeId ? { volumeId: Number(volumeId) } : {}), ...(noDoi === 'true' ? { OR: [{ doi: null }, { doi: '' }] } : {}), ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { articleCode: { contains: q, mode: 'insensitive' } }] } : {}) },
    include: { volume: true, _count: { select: { citedBy: true } } }, orderBy: { publishedAt: 'desc' },
  });
  res.json(rows);
}));

router.get('/articles/:id', requireRole(...PUB), ah(async (req, res) => {
  const a = await prisma.article.findUnique({ where: { id: Number(req.params.id) }, include: { citations: { orderBy: { sortOrder: 'asc' } }, volume: true } });
  if (!a) throw notFound();
  res.json(a);
}));

const articleUpload = upload.fields([{ name: 'manuscript', maxCount: 1 }, { name: 'coverImage', maxCount: 1 }]);
router.post('/articles', requireRole(...PUB), articleUpload, ah(async (req, res) => {
  const b = JSON.parse(req.body.data || '{}');
  const volume = await prisma.volume.findUnique({ where: { id: Number(b.volumeId) } });
  if (!volume) throw bad('Select a volume/issue');
  if (!b.articleCode || !b.title || !b.pages || !b.publishedAt) throw bad('Article ID, title, page(s) and publish date are required');
  const pdf = req.files?.manuscript?.[0];
  if (!pdf) throw bad('Upload the final article PDF');
  if (path.extname(pdf.originalname).toLowerCase() !== '.pdf') throw bad('The article must be uploaded as PDF');
  let ms = null;
  if (b.manuscriptId) {
    ms = await prisma.manuscript.findUnique({ where: { id: Number(b.manuscriptId) } });
    if (!ms || ms.status !== 'READY_TO_PUBLISH') throw bad('The linked manuscript is not ready to publish');
  }
  const article = await prisma.article.create({
    data: {
      articleCode: b.articleCode, manuscriptId: ms?.id ?? null, volumeId: volume.id, title: b.title, sectionId: b.sectionId ? Number(b.sectionId) : null,
      categoryIds: (b.categoryIds || []).map(Number), authors: b.authors || [], keywords: b.keywords || [], abstract: b.abstract || null,
      doi: b.doi || null, pages: String(b.pages), publishedAt: new Date(b.publishedAt), pdfPath: path.basename(pdf.path),
      coverImage: req.files?.coverImage?.[0] ? path.basename(req.files.coverImage[0].path) : null,
    },
  });
  await saveCitations(article.id, b.citations || []);
  if (ms) {
    await engine.transition({ entityType: 'MANUSCRIPT', entityId: ms.id, action: 'PUBLISH', system: true });
    await prisma.workflowTask.updateMany({ where: { entityType: 'MANUSCRIPT', entityId: ms.id, closedAt: null }, data: { closedAt: new Date(), closedById: req.user.id } });
  }
  await audit(req, 'ARTICLE_PUBLISHED', { entityType: 'ARTICLE', entityId: article.id, meta: { manuscriptId: ms?.id } });
  // BR Publisher #6 – displayed on the web page and all users notified
  const users = await prisma.user.findMany({ where: { active: true }, select: { id: true, email: true, active: true } });
  for (const u of users) await notifyUser(u, { title: `New article published: ${article.title}`, body: `"${article.title}" has been published in BJAS Vol. ${volume.volume}, Issue ${volume.issue} (${volume.year}).`, link: `/articles/${article.id}` });
  res.status(201).json(article);
}));

router.put('/articles/:id', requireRole(...PUB), articleUpload, ah(async (req, res) => {
  const b = JSON.parse(req.body.data || '{}');
  const id = Number(req.params.id);
  const data = {
    title: b.title, sectionId: b.sectionId ? Number(b.sectionId) : null, categoryIds: (b.categoryIds || []).map(Number), authors: b.authors, keywords: b.keywords,
    abstract: b.abstract, doi: b.doi || null, pages: b.pages ? String(b.pages) : undefined, publishedAt: b.publishedAt ? new Date(b.publishedAt) : undefined,
    volumeId: b.volumeId ? Number(b.volumeId) : undefined,
  };
  if (req.files?.manuscript?.[0]) data.pdfPath = path.basename(req.files.manuscript[0].path);
  if (req.files?.coverImage?.[0]) data.coverImage = path.basename(req.files.coverImage[0].path);
  const a = await prisma.article.update({ where: { id }, data });
  if (b.citations) await saveCitations(id, b.citations);
  await audit(req, 'ARTICLE_UPDATE', { entityType: 'ARTICLE', entityId: id });
  res.json(a);
}));

async function saveCitations(articleId, citations) {
  await prisma.articleCitation.deleteMany({ where: { articleId } });
  const styles = await prisma.masterItem.findMany({ where: { type: { code: 'CITATION_STYLE' } } });
  let i = 0;
  for (const c of citations) {
    const style = styles.find((s) => s.id === Number(c.styleId));
    const formatted = c.formatted || formatCitation(style?.meta?.template, c.fields || {}) || c.rawText;
    if (!formatted) continue;
    await prisma.articleCitation.create({
      data: { articleId, styleId: style?.id ?? null, rawText: c.rawText || formatted, formatted, fields: c.fields || undefined, citedArticleId: c.citedArticleId && Number(c.citedArticleId) !== articleId ? Number(c.citedArticleId) : null, sortOrder: i++ },
    });
  }
}

module.exports = router;
module.exports.formatCitation = formatCitation;
