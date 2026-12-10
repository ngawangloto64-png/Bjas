#!/usr/bin/env node
/*
 * Harvests published issues/articles from the legacy BJAS OJS site (OJS 3.3) over OAI-PMH and
 * writes a file in the format expected by scripts/migrate-legacy.js (BRD §7).
 *
 *   node scripts/harvest-ojs.js [--out legacy-ojs.json] [--pdfs <dir>] [--base <oai url>]
 *
 *   --pdfs <dir>  also download each article PDF galley into <dir> (sequential, polite delay)
 *
 * Then:  node scripts/migrate-legacy.js validate legacy-ojs.json
 *        node scripts/migrate-legacy.js load legacy-ojs.json
 *
 * Notes
 * - Only metadata exposed publicly via OAI (oai_dc) is harvested. User accounts/passwords and
 *   unpublished submissions are NOT available over OAI; users re-register or sign in via NDI.
 * - OJS section names are mapped onto the SECTION master (see SECTION_MAP); unmapped sections are
 *   kept as-is so migrate-legacy flags them for manual review instead of guessing.
 * - Categories do not exist in OJS; they are left empty and can be assigned after migration.
 */
const fs = require('fs');
const path = require('path');

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1]?.startsWith('--') ? true : arr[i + 1] ?? true]] : acc), []));
const BASE = args.base || 'https://ojs.moal.gov.bt/index.php/bjas/oai';
const OUT = args.out || 'legacy-ojs.json';
const PDF_DIR = args.pdfs && args.pdfs !== true ? args.pdfs : null;
const UA = { 'User-Agent': 'BJAS-migration-harvester/1.0' };

const SECTION_MAP = { articles: 'Research Article', article: 'Research Article', 'research article': 'Research Article', 'research articles': 'Research Article', review: 'Review Paper', 'review article': 'Review Paper', 'review paper': 'Review Paper', 'short communication': 'Short Communication', 'short communications': 'Short Communication', reviews: 'Review Paper', 'review papers': 'Review Paper', 'review articles': 'Review Paper', 'case reports': 'Case Report', 'case report': 'Case Report' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const decode = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&amp;/g, '&').trim();
const all = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => decode(m[1]));
const one = (xml, tag) => all(xml, tag)[0];

async function get(params) {
  const url = `${BASE}?${new URLSearchParams(params)}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      if (attempt === 3) throw new Error(`${url}: ${e.message}`);
      await sleep(2000 * attempt);
    }
  }
}

async function listSets() {
  const xml = await get({ verb: 'ListSets' });
  const map = {};
  for (const s of xml.split('<set>').slice(1)) map[one(s, 'setSpec')] = one(s, 'setName');
  return map;
}

async function listRecords() {
  const out = [];
  let params = { verb: 'ListRecords', metadataPrefix: 'oai_dc' };
  for (;;) {
    const xml = await get(params);
    for (const rec of xml.split('<record>').slice(1)) {
      if (/<header[^>]*status="deleted"/.test(rec)) continue;
      out.push(rec);
    }
    const token = /<resumptionToken[^>]*>([^<]+)<\/resumptionToken>/.exec(xml)?.[1];
    process.stdout.write(`\r  harvested ${out.length} records…`);
    if (!token) break;
    params = { verb: 'ListRecords', resumptionToken: decode(token) };
    await sleep(500);
  }
  process.stdout.write('\n');
  return out;
}

// "Bhutan Journal of Animal Science; Vol. 5 No. 1 (2021): BJAS; 95-102"
function parseSource(sources) {
  const s = sources.find((x) => /Vol\.|No\.|\(\d{4}\)/.test(x)) || '';
  const volume = /Vol\.\s*([\w.-]+)/.exec(s)?.[1];
  const issue = /No\.\s*([\w.-]+)/.exec(s)?.[1];
  const year = /\((\d{4})\)/.exec(s)?.[1];
  const pages = /;\s*([\divxlc]+\s*[-–]\s*[\divxlc]+|\d+)\s*$/i.exec(s)?.[1]?.replace(/\s|–/g, (c) => (c === '–' ? '-' : ''));
  const issueTitle = /\):\s*([^;]+)/.exec(s)?.[1]?.trim();
  return { volume, issue, year, pages, issueTitle, raw: s };
}

// "Namgyel, Ugyen" → "Ugyen Namgyel"
const personName = (c) => (c.includes(',') ? c.split(',').map((x) => x.trim()).reverse().join(' ') : c);

async function main() {
  console.log(`Harvesting ${BASE}`);
  const sets = await listSets().catch(() => ({}));
  const records = await listRecords();
  const volumes = new Map();
  const skipped = [];
  for (const rec of records) {
    const id = /<identifier>oai:[^:]+:article\/(\d+)<\/identifier>/.exec(rec)?.[1];
    const meta = rec.split('<metadata>')[1] || '';
    const title = one(meta, 'dc:title');
    const src = parseSource(all(meta, 'dc:source'));
    const setSpec = all(rec, 'setSpec').find((s) => s.startsWith('bjas:'));
    const sectionName = sets[setSpec] || setSpec?.split(':')[1];
    if (!id || !title) { skipped.push({ id, reason: 'missing id/title' }); continue; }
    const dcDate = one(meta, 'dc:date');
    if (!src.year && dcDate) src.year = dcDate.slice(0, 4);
    const special = !src.volume;
    const vKey = special ? `SI-${src.year || 'unknown'}` : `${src.volume}/${src.issue || '1'}`;
    if (!volumes.has(vKey)) {
      volumes.set(vKey, {
        volume: special ? `SI-${src.year || ''}` : src.volume, issue: special ? '1' : src.issue || '1', year: Number(src.year) || null,
        title: special ? `BJAS Special Issue (${src.year || ''})` : `BJAS Vol. ${src.volume} No. ${src.issue || 1} (${src.year})`,
        description: src.issueTitle && src.issueTitle !== 'BJAS' ? src.issueTitle : 'Migrated from the legacy BJAS OJS archive.',
        articles: [],
      });
    }
    const relation = all(meta, 'dc:relation').find((r) => /\/article\/view\/\d+\/\d+/.test(r));
    const doi = all(meta, 'dc:identifier').find((x) => /10\.\d{4,}\//.test(x))?.replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
    volumes.get(vKey).articles.push({
      articleCode: `BJAS-OJS-${id}`,
      title,
      section: SECTION_MAP[String(sectionName || '').toLowerCase()] || sectionName || null,
      categories: [],
      authors: all(meta, 'dc:creator').map((c) => ({ name: personName(c) })),
      keywords: all(meta, 'dc:subject').flatMap((s) => s.split(/;\s*/)).filter(Boolean),
      abstract: one(meta, 'dc:description')?.replace(/<[^>]+>/g, ''),
      doi: doi || null,
      pages: src.pages || null,
      publishedAt: one(meta, 'dc:date') || (src.year ? `${src.year}-01-01` : null),
      legacyUrl: all(meta, 'dc:identifier').find((x) => x.includes('/article/view/')),
      pdfUrl: relation ? relation.replace('/article/view/', '/article/download/') : null,
    });
  }

  if (PDF_DIR) {
    fs.mkdirSync(PDF_DIR, { recursive: true });
    const arts = [...volumes.values()].flatMap((v) => v.articles).filter((a) => a.pdfUrl);
    let n = 0;
    for (const a of arts) {
      const file = path.join(PDF_DIR, `${a.articleCode}.pdf`);
      if (!fs.existsSync(file)) {
        try {
          const res = await fetch(a.pdfUrl, { headers: UA });
          const buf = Buffer.from(await res.arrayBuffer());
          if (res.ok && buf.subarray(0, 4).toString() === '%PDF') fs.writeFileSync(file, buf);
          else skipped.push({ id: a.articleCode, reason: `PDF not downloadable (${res.status})` });
          await sleep(800);
        } catch (e) { skipped.push({ id: a.articleCode, reason: `PDF error ${e.message}` }); }
      }
      if (fs.existsSync(file)) a.pdfFile = path.resolve(file);
      process.stdout.write(`\r  PDFs ${++n}/${arts.length}`);
    }
    process.stdout.write('\n');
  }

  const out = { source: `OJS OAI-PMH harvest ${BASE} on ${new Date().toISOString()}`, volumes: [...volumes.values()].sort((a, b) => (a.year || 0) - (b.year || 0)), skipped };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  const count = out.volumes.reduce((s, v) => s + v.articles.length, 0);
  console.log(`Wrote ${OUT}: ${out.volumes.length} issue(s), ${count} article(s), ${skipped.length} skipped`);
  for (const v of out.volumes) console.log(`  ${v.title.padEnd(32)} ${String(v.articles.length).padStart(3)} article(s)`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
