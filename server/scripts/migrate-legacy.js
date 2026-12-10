#!/usr/bin/env node
/*
 * Legacy data migration (BRD §7) – imports published issues/articles exported from the old OJS
 * site (or spreadsheets) into BJAS.
 *
 *   node scripts/migrate-legacy.js validate <file.json>     # dry run: validate only, nothing loaded
 *   node scripts/migrate-legacy.js load <file.json>         # validate + load valid records as a batch
 *   node scripts/migrate-legacy.js rollback <batchId>       # remove everything loaded by that batch
 *   node scripts/migrate-legacy.js list                     # list batches
 *
 * Input format (see scripts/legacy-sample.json):
 *   { "source": "OJS export 2026-10", "volumes": [ { "volume","issue","year","title","description",
 *       "articles": [ { "articleCode","title","section","categories":[..],"authors":[{name,affiliation,orcid}],
 *                      "keywords":[..],"abstract","doi","pages","publishedAt","pdfFile" } ] } ] }
 *
 * - Every record is validated against the data model and Master data (section/category labels).
 * - Invalid records are NOT loaded; they are stored on the batch as "flagged" for manual review.
 * - Loaded rows carry migrated=true and migrationBatch=<id> so they stay traceable.
 * - Rollback deletes only that batch's rows; other batches and native data are untouched.
 * - The source file is never modified or deleted.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const [, , cmd, arg] = process.argv;

async function masterMap(code) {
  const items = await prisma.masterItem.findMany({ where: { type: { code } } });
  return new Map(items.map((i) => [i.label.toLowerCase(), i.id]));
}

async function validate(data) {
  const sections = await masterMap('SECTION');
  const categories = await masterMap('CATEGORY');
  const ok = [];
  const flagged = [];
  const codes = new Set((await prisma.article.findMany({ select: { articleCode: true } })).map((a) => a.articleCode));
  for (const v of data.volumes || []) {
    const vErr = [];
    if (!v.volume || !v.issue) vErr.push('volume/issue missing');
    if (!(Number(v.year) > 1900)) vErr.push('invalid year');
    if (!v.title) vErr.push('title missing');
    if (vErr.length) { flagged.push({ type: 'volume', ref: `${v.volume}/${v.issue}`, errors: vErr }); continue; }
    const arts = [];
    for (const a of v.articles || []) {
      const e = [];
      if (!a.articleCode) e.push('articleCode missing');
      else if (codes.has(a.articleCode)) e.push('articleCode already exists');
      if (!a.title) e.push('title missing');
      if (!a.pages) e.push('pages missing');
      if (!a.publishedAt || Number.isNaN(Date.parse(a.publishedAt))) e.push('invalid publishedAt');
      const sectionId = a.section ? sections.get(String(a.section).toLowerCase()) : null;
      if (a.section && !sectionId) e.push(`unknown section "${a.section}" (not in masters)`);
      const categoryIds = (a.categories || []).map((c) => categories.get(String(c).toLowerCase()));
      if (categoryIds.some((c) => !c)) e.push('unknown category (not in masters)');
      if (a.pdfFile && !fs.existsSync(a.pdfFile)) e.push(`pdf not found: ${a.pdfFile}`);
      if (e.length) flagged.push({ type: 'article', ref: a.articleCode || a.title, errors: e });
      else { codes.add(a.articleCode); arts.push({ ...a, sectionId, categoryIds }); }
    }
    ok.push({ ...v, articles: arts });
  }
  return { ok, flagged };
}

async function load(file, dry) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { ok, flagged } = await validate(data);
  const counts = { volumes: ok.length, articles: ok.reduce((s, v) => s + v.articles.length, 0), flagged: flagged.length };
  console.log(`Validated: ${counts.volumes} volume(s), ${counts.articles} article(s) valid, ${counts.flagged} record(s) flagged for manual review`);
  flagged.forEach((f) => console.log(`  ⚑ ${f.type} ${f.ref}: ${f.errors.join('; ')}`));
  if (dry) return;
  const batchId = `MIG-${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}`;
  try {
    await prisma.$transaction(async (tx) => {
      for (const v of ok) {
        let vol = await tx.volume.findUnique({ where: { volume_issue: { volume: String(v.volume), issue: String(v.issue) } } });
        if (!vol) vol = await tx.volume.create({ data: { volume: String(v.volume), issue: String(v.issue), year: Number(v.year), title: v.title, description: v.description || v.title, isPublished: true, publishedAt: new Date(`${v.year}-01-01`), migrated: true, migrationBatch: batchId } });
        for (const a of v.articles) {
          let pdfPath = null;
          if (a.pdfFile) {
            pdfPath = `${batchId}-${path.basename(a.pdfFile)}`;
            fs.copyFileSync(a.pdfFile, path.join(__dirname, '..', 'uploads', pdfPath));
          }
          await tx.article.create({ data: { articleCode: a.articleCode, volumeId: vol.id, title: a.title, sectionId: a.sectionId, categoryIds: a.categoryIds, authors: a.authors || [], keywords: a.keywords || [], abstract: a.abstract || null, doi: a.doi || null, pages: String(a.pages), publishedAt: new Date(a.publishedAt), pdfPath, migrated: true, migrationBatch: batchId } });
        }
      }
      await tx.migrationBatch.create({ data: { id: batchId, source: data.source || path.basename(file), status: 'LOADED', summary: counts, flagged } });
    });
    console.log(`Loaded batch ${batchId}. Roll back with: node scripts/migrate-legacy.js rollback ${batchId}`);
  } catch (e) {
    await prisma.migrationBatch.create({ data: { id: batchId, source: data.source || path.basename(file), status: 'FAILED', summary: { error: e.message }, flagged } });
    console.error(`Batch ${batchId} failed and was not loaded: ${e.message}`);
    process.exitCode = 1;
  }
}

async function rollback(batchId) {
  const b = await prisma.migrationBatch.findUnique({ where: { id: batchId } });
  if (!b || b.status !== 'LOADED') throw new Error('Batch not found or not loaded');
  await prisma.$transaction(async (tx) => {
    const arts = await tx.article.findMany({ where: { migrationBatch: batchId }, select: { id: true } });
    await tx.articleCitation.deleteMany({ where: { OR: [{ articleId: { in: arts.map((a) => a.id) } }, { citedArticleId: { in: arts.map((a) => a.id) } }] } });
    await tx.articleStat.deleteMany({ where: { articleId: { in: arts.map((a) => a.id) } } });
    await tx.article.deleteMany({ where: { migrationBatch: batchId } });
    await tx.volume.deleteMany({ where: { migrationBatch: batchId, articles: { none: {} } } });
    await tx.migrationBatch.update({ where: { id: batchId }, data: { status: 'ROLLED_BACK' } });
  });
  console.log(`Batch ${batchId} rolled back.`);
}

(async () => {
  if (cmd === 'validate') await load(arg, true);
  else if (cmd === 'load') await load(arg, false);
  else if (cmd === 'rollback') await rollback(arg);
  else if (cmd === 'list') console.table((await prisma.migrationBatch.findMany({ orderBy: { createdAt: 'desc' } })).map((b) => ({ id: b.id, source: b.source, status: b.status, ...b.summary })));
  else console.log('Usage: migrate-legacy.js validate|load <file.json> | rollback <batchId> | list');
})().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
