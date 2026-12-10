/* eslint-disable no-console */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
const definitions = require('../src/workflow/definitions');

const prisma = new PrismaClient();

const ROLES = [
  ['SYSTEM_ADMIN', 'System Administrator'], ['EIC', 'Editor-in-Chief'], ['EDITORIAL_BOARD', 'Editorial Board Member'],
  ['REVIEWER', 'Reviewer'], ['COPY_EDITOR', 'Copy Editor'], ['PUBLISHER', 'Publisher'], ['AUTHOR', 'Author / Researcher'],
  ['MEMBER_SECRETARY', 'Member Secretary (NLRC)'], ['LRAC_MEMBER_SECRETARY', 'LRAC Member Secretary (DoL)'],
  ['COMMITTEE_MEMBER', 'LRTC / LRAC Committee Member'], ['ABSTRACT_MANAGER', 'Abstract Manager'], ['ABSTRACT_COMMITTEE', 'Abstract Committee Member'],
  ['MANAGEMENT', 'Management / Chairperson'], ['WEB_MANAGER', 'Web Manager (CMS)'],
];
const MODULES = ['users', 'roles', 'masters', 'settings', 'workflows', 'cms', 'reports', 'audit'];
const ACTIONS = ['create', 'read', 'update', 'delete'];
const ROLE_PERMS = {
  EIC: ['users:read', 'reports:read'],
  WEB_MANAGER: ['cms:create', 'cms:read', 'cms:update', 'cms:delete'],
  MANAGEMENT: ['reports:read', 'masters:read', 'settings:read'],
};

const MASTERS = {
  SECTION: { name: 'Article section', items: ['Research Article', 'Review Paper', 'Short Communication', 'Case Report'] },
  CATEGORY: { name: 'Category / Thematic area', items: ['Dairy', 'Poultry', 'Piggery', 'Fishery', 'Animal Nutrition', 'Animal Health', 'Animal Breeding & Genetics', 'Feed & Fodder', 'Apiculture', 'Livestock Economics'] },
  SUBMISSION_CHECKLIST: { name: 'Submission requirements checklist', items: [
    'Manuscript has not been previously published and is also not currently under review or consideration by another journal (or an explanation has been provided in Comments to the Editor).',
    'The submission file is in Microsoft Word or OpenOffice file format.',
    'Where available, URLs for the references have been provided.',
    'The text is single-spaced; uses a 12-point font; employs italics, rather than underlining (except with URL addresses); and all illustrations, figures, and tables are placed within the text at the appropriate points, rather than at the end.',
    'The text adheres to the stylistic and bibliographic requirements outlined in the Author Guidelines.',
  ], meta: { mandatory: true } },
  COPYRIGHT_STATEMENT: { name: 'Copyright & privacy acknowledgements', items: ['Yes, I agree to abide by the terms of the copyright statement.', 'Yes, I agree to have my data collected and stored according to the privacy statement.'], meta: { mandatory: true } },
  COI_STATEMENT: { name: 'Conflict of interest declaration', items: ['The authors have no conflict of interest (CoI) or affiliation with any organizations with a direct or indirect financial interest in the subject matter discussed in the manuscript.'], meta: { mandatory: true } },
  MANUSCRIPT_FILE_TYPE: { name: 'Manuscript file type', items: ['Article Text', 'Data Analysis', 'Figures', 'Supplementary Material'] },
  REJECTION_REASON: { name: 'Manuscript rejection reason', items: ['Out of journal scope', 'Insufficient originality', 'Does not comply with submission guidelines', 'Methodological flaws', 'Plagiarism detected', 'Recommended for rejection by reviewers'] },
  FUNDING_TYPE: { name: 'Funding type', items: ['Self', 'Government', 'Donor'] },
  CURRENCY: { name: 'Currency', items: ['BTN', 'USD', 'INR', 'EUR'] },
  AI_CATEGORY: { name: 'Category of AI used', items: ['Language editing / grammar', 'Literature search', 'Data analysis', 'Content generation', 'Image generation'] },
  SPECIES: { name: 'Animal species', items: ['Cattle', 'Yak', 'Mithun', 'Buffalo', 'Sheep', 'Goat', 'Pig', 'Poultry (chicken)', 'Fish', 'Honey bee', 'Horse'] },
  EVENT_TYPE: { name: 'Event type', items: ['Annual Livestock Research Symposium', 'National Conference', 'Workshop'] },
  HIGHEST_QUALIFICATION: { name: 'Highest qualification', items: ['Certificate', 'Diploma', "Bachelor's", "Master's", 'PhD', 'Post-doctorate'] },
  COUNTRY: { name: 'Country', items: ['Bhutan', 'India', 'Nepal', 'Bangladesh', 'Thailand', 'Japan', 'Australia', 'United States', 'United Kingdom', 'Germany', 'China', 'Other'] },
  COUNTRY_CODE: { name: 'Phone country code', items: ['+975', '+91', '+977', '+880', '+66', '+81', '+61', '+1', '+44', '+49', '+86'] },
  CITATION_STYLE: { name: 'Citation style (form builder)', items: [] },
  IMPORTANT_LINK: { name: 'Important links (public sidebar)', items: [] },
  DZONGKHAG: { name: 'Dzongkhag', items: ['Thimphu', 'Paro', 'Punakha', 'Wangdue Phodrang', 'Bumthang', 'Trongsa', 'Sarpang', 'Chukha', 'Trashigang', 'Mongar'] },
};

const CITATION_STYLES = [
  { label: 'BJAS (customised)', template: '{authors} ({year}). {title}. {journal}, {volume}({issue}), {pages}. {doi}' },
  { label: 'APA', template: '{authors} ({year}). {title}. {journal}, {volume}({issue}), {pages}. https://doi.org/{doi}' },
  { label: 'Chicago', template: '{authors}. "{title}." {journal} {volume}, no. {issue} ({year}): {pages}. {doi}' },
  { label: 'Harvard', template: "{authors} ({year}) '{title}', {journal}, {volume}({issue}), pp. {pages}. {doi}" },
].map((s) => ({ ...s, meta: { template: s.template, fields: ['authors', 'year', 'title', 'journal', 'volume', 'issue', 'pages', 'doi'] } }));

const TATS = [
  ['MS_EIC_SCREENING', 'Journal', 'EIC initial screening', 2], ['MS_REVIEW', 'Journal', 'Peer review', 10], ['MS_EIC_REVIEW', 'Journal', 'EIC editorial review', 3],
  ['MS_AUTHOR_REVISION_MAJOR', 'Journal', 'Author major revision', 7], ['MS_AUTHOR_REVISION_MINOR', 'Journal', 'Author minor revision', 3],
  ['MS_EIC_FINAL', 'Journal', 'EIC final manuscript', 3], ['MS_AUTHOR_PROOFREAD', 'Journal', 'Author proof-reading & consent', 5],
  ['MS_COPY_EDIT', 'Journal', 'Copy editing', 5], ['MS_PUBLISH', 'Journal', 'Publishing', 10],
  ['PR_MS_SCREENING', 'Research proposal', 'Member Secretary initial screening', 2], ['PR_LRTC_REVIEW', 'Research proposal', 'LRTC review', 5],
  ['PR_AUTHOR_REVISION', 'Research proposal', 'Researcher revision', 5], ['PR_LRTC_ENDORSE', 'Research proposal', 'LRTC Chair endorsement', 3],
  ['PR_LRAC_SETUP', 'Research proposal', 'LRAC Member Secretary setup', 2], ['PR_LRAC_REVIEW', 'Research proposal', 'LRAC review', 5], ['PR_LRAC_ENDORSE', 'Research proposal', 'LRAC Chair endorsement', 3],
  ['AB_SCREENING', 'Abstract', 'Abstract Manager screening', 3], ['AB_REVIEW', 'Abstract', 'Committee review', 5], ['AB_ENDORSE', 'Abstract', 'Chairperson endorsement', 3],
];

const CMS = [
  ['aim-and-scope', 'Aim & Scope', 'The Bhutan Journal of Animal Science (BJAS), founded in 2016 and published annually by the National Livestock Research Centre (NLRC), Department of Livestock, publishes original research on livestock production, animal health, nutrition, breeding, dairy, poultry, fisheries and related fields relevant to Bhutan and the region.'],
  ['submissions', 'Submissions', 'Use the "Upload Manuscript" button to submit. Prepare the manuscript in Microsoft Word, single-spaced, 12-point font, with figures and tables placed within the text. Bhutanese authors may verify with Bhutan NDI. All submissions undergo double-blind peer review by at least two reviewers.'],
  ['editorial-team', 'Editorial Team', 'The editorial team is listed below. Members are drawn from NLRC, the Department of Livestock and partner institutions.'],
  ['forward', 'Foreword', 'Foreword from the Editor-in-Chief.'],
  ['contact', 'Contact', 'National Livestock Research Centre (NLRC)\nDepartment of Livestock (DoL)\nMinistry of Agriculture and Livestock\nPostal code: 32001\nPABX: +975-3-631194\nBumthang\n\n## Principal Contact\nPema Thinley\nNational Livestock Research Centre, MoAL\nPhone: +975 17706631\nEmail: pemathinley2@moal.gov.bt\n\n## Support Contact\nGyembo Tsheten\nPhone: +975 17668466\nEmail: gtsheten@moal.gov.bt'],
];

async function main() {
  console.log('Seeding BJAS…');
  // roles & permissions
  for (const [code, name] of ROLES) await prisma.role.upsert({ where: { code }, update: { name, isSystem: true }, create: { code, name, isSystem: true } });
  for (const m of MODULES) for (const a of ACTIONS) await prisma.permission.upsert({ where: { module_action: { module: m, action: a } }, update: {}, create: { module: m, action: a } });
  const perms = await prisma.permission.findMany();
  const roles = await prisma.role.findMany();
  const roleId = (c) => roles.find((r) => r.code === c).id;
  for (const p of perms) await prisma.rolePermission.upsert({ where: { roleId_permissionId: { roleId: roleId('SYSTEM_ADMIN'), permissionId: p.id } }, update: {}, create: { roleId: roleId('SYSTEM_ADMIN'), permissionId: p.id } });
  for (const [role, list] of Object.entries(ROLE_PERMS)) for (const key of list) {
    const p = perms.find((x) => `${x.module}:${x.action}` === key);
    await prisma.rolePermission.upsert({ where: { roleId_permissionId: { roleId: roleId(role), permissionId: p.id } }, update: {}, create: { roleId: roleId(role), permissionId: p.id } });
  }

  // masters
  for (const [code, def] of Object.entries(MASTERS)) {
    const t = await prisma.masterType.upsert({ where: { code }, update: { name: def.name }, create: { code, name: def.name } });
    let i = 0;
    for (const label of def.items) {
      const c = label.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 60);
      await prisma.masterItem.upsert({ where: { typeId_code: { typeId: t.id, code: c } }, update: {}, create: { typeId: t.id, code: c, label, sortOrder: i++, meta: def.meta } });
    }
  }
  const citeType = await prisma.masterType.findUnique({ where: { code: 'CITATION_STYLE' } });
  for (const [i, s] of CITATION_STYLES.entries()) {
    const c = s.label.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    await prisma.masterItem.upsert({ where: { typeId_code: { typeId: citeType.id, code: c } }, update: { meta: s.meta }, create: { typeId: citeType.id, code: c, label: s.label, sortOrder: i, meta: s.meta } });
  }
  const linkType = await prisma.masterType.findUnique({ where: { code: 'IMPORTANT_LINK' } });
  for (const [i, [label, url]] of [['Department of Livestock', 'https://www.dol.gov.bt'], ['Ministry of Agriculture and Livestock', 'https://www.moal.gov.bt']].entries()) {
    const c = label.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    await prisma.masterItem.upsert({ where: { typeId_code: { typeId: linkType.id, code: c } }, update: {}, create: { typeId: linkType.id, code: c, label, sortOrder: i, meta: { url } } });
  }
  // hierarchical masters: Dzongkhag → Gewog → Village
  const dz = await prisma.masterType.findUnique({ where: { code: 'DZONGKHAG' } });
  const gewog = await prisma.masterType.upsert({ where: { code: 'GEWOG' }, update: { parentTypeId: dz.id }, create: { code: 'GEWOG', name: 'Gewog', parentTypeId: dz.id } });
  const village = await prisma.masterType.upsert({ where: { code: 'VILLAGE' }, update: { parentTypeId: gewog.id }, create: { code: 'VILLAGE', name: 'Village', parentTypeId: gewog.id } });
  const geo = { Thimphu: { Chang: ['Hongtsho', 'Taba'], Kawang: ['Begana', 'Dodena'] }, Bumthang: { Chhoekhor: ['Jakar', 'Kharsat'], Ura: ['Ura', 'Shingkhar'] }, Sarpang: { Gelephu: ['Pelrithang', 'Jigmeling'] } };
  for (const [d, gs] of Object.entries(geo)) {
    const di = await prisma.masterItem.findFirst({ where: { typeId: dz.id, label: d } });
    for (const [g, vs] of Object.entries(gs)) {
      const gi = await prisma.masterItem.upsert({ where: { typeId_code: { typeId: gewog.id, code: g.toUpperCase() } }, update: {}, create: { typeId: gewog.id, code: g.toUpperCase(), label: g, parentId: di.id } });
      for (const v of vs) await prisma.masterItem.upsert({ where: { typeId_code: { typeId: village.id, code: `${g}_${v}`.toUpperCase() } }, update: {}, create: { typeId: village.id, code: `${g}_${v}`.toUpperCase(), label: v, parentId: gi.id } });
    }
  }

  // TAT, holidays, settings
  for (const [key, module, stage, days] of TATS) await prisma.tatSetting.upsert({ where: { key }, update: {}, create: { key, module, stage, workingDays: days, reminderDaysBefore: 1, escalateToRole: module === 'Journal' ? 'EIC' : module === 'Abstract' ? 'ABSTRACT_MANAGER' : 'MEMBER_SECRETARY' } });
  const year = new Date().getFullYear();
  for (const [md, name] of [['02-21', "Birth Anniversary of His Majesty the King"], ['05-02', 'Birth Anniversary of the Third Druk Gyalpo'], ['11-01', 'Coronation of His Majesty the King'], ['11-11', 'Birth Anniversary of the Fourth Druk Gyalpo'], ['12-17', 'National Day']]) {
    for (const y of [year, year + 1]) await prisma.holiday.upsert({ where: { date: new Date(`${y}-${md}T00:00:00Z`) }, update: {}, create: { date: new Date(`${y}-${md}T00:00:00Z`), name } });
  }
  const settings = { weeklyOffDays: [0, 6], journalName: 'Bhutan Journal of Animal Science', abstractTitleMaxLength: 250, manuscriptSubmissionWindow: { from: `${year}-01-01`, to: `${year}-08-31`, note: 'Manuscripts are accepted year-round; those received within the window are considered for this year\'s issue.' } };
  for (const [key, value] of Object.entries(settings)) await prisma.systemSetting.upsert({ where: { key }, update: {}, create: { key, value } });

  // workflows
  for (const def of definitions) {
    const wf = await prisma.workflowDefinition.upsert({ where: { code: def.code }, update: { name: def.name, description: def.description }, create: { code: def.code, name: def.name, description: def.description } });
    for (const [i, s] of def.states.entries()) {
      await prisma.workflowState.upsert({ where: { workflowId_code: { workflowId: wf.id, code: s.code } }, update: { label: s.label, publicLabel: s.publicLabel, assigneeRole: s.assigneeRole, tatKey: s.tatKey, isInitial: !!s.isInitial, isFinal: !!s.isFinal, sortOrder: i }, create: { workflowId: wf.id, code: s.code, label: s.label, publicLabel: s.publicLabel, assigneeRole: s.assigneeRole, tatKey: s.tatKey, isInitial: !!s.isInitial, isFinal: !!s.isFinal, sortOrder: i } });
    }
    for (const [i, t] of def.transitions.entries()) {
      const data = { toState: t.toState, label: t.label, allowedRoles: t.allowedRoles, guards: t.guards, effects: t.effects, requiresRemarks: t.requiresRemarks, notifyTargets: t.notifyTargets, sortOrder: i };
      await prisma.workflowTransition.upsert({ where: { workflowId_fromState_action: { workflowId: wf.id, fromState: t.fromState, action: t.action } }, update: data, create: { workflowId: wf.id, fromState: t.fromState, action: t.action, ...data } });
    }
  }

  // endorsement template & CMS
  if (!(await prisma.endorsementTemplate.count())) {
    await prisma.endorsementTemplate.create({ data: { version: 1, title: 'Endorsement of Research Proposal', declarationStatement: 'This is to certify that the above research proposal has been reviewed and endorsed by the Livestock Research Technical/Advisory Committee for implementation, subject to compliance with applicable ethical guidelines and reporting requirements of the Department of Livestock.', signatoryName: 'Chairperson', signatoryDesignation: 'Livestock Research Committee, Department of Livestock' } });
  }
  for (const [i, [slug, title, content]] of CMS.entries()) await prisma.cmsPage.upsert({ where: { slug }, update: {}, create: { slug, title, content, sortOrder: i } });

  // demo users (password for all: Bjas@2026)
  const hash = await bcrypt.hash('Bjas@2026', 12);
  const cat = async (label) => (await prisma.masterItem.findFirst({ where: { label, type: { code: 'CATEGORY' } } })).id;
  const DEMO = [
    { email: 'admin@bjas.bt', name: 'System Administrator', roles: ['SYSTEM_ADMIN'] },
    { email: 'eic@bjas.bt', name: 'Karma Wangchuk', cid: '11000000001', isBhutanese: true, agency: 'National Livestock Research Centre', roles: ['EIC', 'AUTHOR', 'MANAGEMENT'], spec: ['Animal Nutrition'] },
    { email: 'ebm@bjas.bt', name: 'Pema Choden', cid: '11000000002', isBhutanese: true, agency: 'Department of Livestock', roles: ['EDITORIAL_BOARD', 'REVIEWER'], spec: ['Animal Health', 'Dairy'] },
    { email: 'reviewer1@bjas.bt', name: 'Dr. Anita Sharma', country: 'India', affiliation: 'ICAR – National Dairy Research Institute', roles: ['REVIEWER'], spec: ['Dairy', 'Animal Nutrition'] },
    { email: 'reviewer2@bjas.bt', name: 'Dr. Kenji Sato', country: 'Japan', affiliation: 'Hokkaido University', roles: ['REVIEWER'], spec: ['Dairy', 'Animal Breeding & Genetics', 'Poultry'] },
    { email: 'copyeditor@bjas.bt', name: 'Tashi Lhamo', cid: '11000000004', isBhutanese: true, roles: ['COPY_EDITOR'] },
    { email: 'publisher@bjas.bt', name: 'Ugyen Tshering', cid: '11000000005', isBhutanese: true, roles: ['PUBLISHER', 'WEB_MANAGER'] },
    { email: 'author@bjas.bt', name: 'Sonam Dorji', cid: '11000000003', isBhutanese: true, agency: 'National Livestock Research Centre', roles: ['AUTHOR'] },
    { email: 'ms@bjas.bt', name: 'Dechen Wangmo', cid: '11000000006', isBhutanese: true, roles: ['MEMBER_SECRETARY', 'COMMITTEE_MEMBER', 'AUTHOR'] },
    { email: 'lrac.ms@bjas.bt', name: 'Kinley Dorji', roles: ['LRAC_MEMBER_SECRETARY', 'COMMITTEE_MEMBER'] },
    { email: 'lrtc.chair@bjas.bt', name: 'Dr. Jigme Namgyel', roles: ['COMMITTEE_MEMBER'] },
    { email: 'lrtc.member@bjas.bt', name: 'Sangay Wangdi', roles: ['COMMITTEE_MEMBER'] },
    { email: 'lrac.chair@bjas.bt', name: 'Dasho Tshering Penjor', roles: ['COMMITTEE_MEMBER'] },
    { email: 'abstracts@bjas.bt', name: 'Nima Lhamo', roles: ['ABSTRACT_MANAGER', 'ABSTRACT_COMMITTEE'] },
    { email: 'abstract.chair@bjas.bt', name: 'Dr. Phuntsho Wangdi', roles: ['ABSTRACT_COMMITTEE'] },
    { email: 'management@bjas.bt', name: 'Director, NLRC', roles: ['MANAGEMENT'] },
  ];
  for (const u of DEMO) {
    const data = { name: u.name, isBhutanese: !!u.isBhutanese, cid: u.cid || null, country: u.country || 'Bhutan', agency: u.agency || null, affiliation: u.affiliation || u.agency || 'NLRC', passwordHash: hash, mustChangePassword: false, identitySource: u.cid ? 'DCRC' : 'MANUAL', lockedFields: u.cid ? ['cid', 'name', 'country'] : [] };
    const user = await prisma.user.upsert({ where: { email: u.email }, update: {}, create: { email: u.email, ...data } });
    for (const r of u.roles) await prisma.userRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: roleId(r) } }, update: {}, create: { userId: user.id, roleId: roleId(r) } });
    for (const s of u.spec || []) { const cid = await cat(s); await prisma.userSpecialisation.upsert({ where: { userId_categoryId: { userId: user.id, categoryId: cid } }, update: {}, create: { userId: user.id, categoryId: cid } }); }
  }

  // legacy (migrated) issues & articles so the portal is not empty
  // set SEED_DEMO_ARTICLES=false when the real archive will be migrated from the legacy OJS site
  if (process.env.SEED_DEMO_ARTICLES !== 'false' && !(await prisma.volume.count())) {
    const research = (await prisma.masterItem.findFirst({ where: { label: 'Research Article' } })).id;
    const v1 = await prisma.volume.create({ data: { volume: '8', issue: '1', year: year - 1, title: 'BJAS Volume 8, Issue 1', description: 'Annual issue of the Bhutan Journal of Animal Science.', isPublished: true, publishedAt: new Date(year - 1, 10, 1), migrated: true } });
    const v2 = await prisma.volume.create({ data: { volume: '9', issue: '1', year, title: 'BJAS Volume 9, Issue 1', description: 'Current annual issue of the Bhutan Journal of Animal Science.', isPublished: true, isCurrent: true, publishedAt: new Date(year, 5, 1), migrated: true } });
    const a1 = await prisma.article.create({ data: { articleCode: `BJAS-${year - 1}-001`, volumeId: v1.id, title: 'Milk yield and composition of Jersey crossbred cattle under smallholder management in western Bhutan', sectionId: research, categoryIds: [await cat('Dairy')], authors: [{ name: 'Sonam Dorji', affiliation: 'NLRC', isCorresponding: true }, { name: 'Pema Choden', affiliation: 'DoL' }], keywords: ['Jersey', 'milk yield', 'smallholder'], abstract: 'A study of milk yield and composition of Jersey crossbred cattle across 120 smallholder farms in western Bhutan.', pages: '1-12', publishedAt: new Date(year - 1, 10, 1), doi: '10.55555/bjas.2025.001', views: 320, downloads: 141, migrated: true } });
    await prisma.article.create({ data: { articleCode: `BJAS-${year - 1}-002`, volumeId: v1.id, title: 'Prevalence of gastrointestinal parasites in yaks of Bumthang', sectionId: research, categoryIds: [await cat('Animal Health')], authors: [{ name: 'Tashi Lhamo', affiliation: 'NCAH' }], keywords: ['yak', 'parasites', 'Bumthang'], abstract: 'Faecal samples from 400 yaks were examined for gastrointestinal parasites.', pages: '13-24', publishedAt: new Date(year - 1, 10, 1), views: 210, downloads: 88, migrated: true } });
    const a3 = await prisma.article.create({ data: { articleCode: `BJAS-${year}-001`, volumeId: v2.id, title: 'Effect of locally available feed resources on broiler growth performance', sectionId: research, categoryIds: [await cat('Poultry'), await cat('Animal Nutrition')], authors: [{ name: 'Karma Wangchuk', affiliation: 'NLRC', isCorresponding: true }], keywords: ['broiler', 'feed', 'growth'], abstract: 'Broiler growth performance was compared across diets formulated from locally available feed resources.', pages: '1-10', publishedAt: new Date(year, 5, 1), views: 95, downloads: 40, migrated: true } });
    await prisma.articleCitation.create({ data: { articleId: a3.id, rawText: 'Dorji S, Choden P (2025). Milk yield and composition of Jersey crossbred cattle under smallholder management in western Bhutan. Bhutan Journal of Animal Science, 8(1), 1-12.', formatted: 'Dorji S, Choden P (2025). Milk yield and composition of Jersey crossbred cattle under smallholder management in western Bhutan. Bhutan Journal of Animal Science, 8(1), 1-12.', citedArticleId: a1.id } });
  }
  if (!(await prisma.announcement.count())) {
    await prisma.announcement.create({ data: { type: 'CALL_FOR_PAPERS', title: `Call for papers: BJAS Volume 10 (${year + 1})`, body: 'BJAS invites original research articles, review papers and short communications on all aspects of animal science. Submit through "Upload Manuscript".' } });
  }
  if (!(await prisma.event.count())) {
    const evType = await prisma.masterItem.findFirst({ where: { type: { code: 'EVENT_TYPE' } } });
    const now = Date.now();
    const ev = await prisma.event.create({ data: { code: `BJAS-EV-${year}-0001`, eventTypeId: evType.id, title: `${year + 1} Annual Livestock Research Symposium`, description: 'Researchers are invited to submit abstracts of completed livestock research for oral and poster presentation.', venue: 'NLRC, Bumthang', eventFrom: new Date(now + 60 * 86400000), eventTo: new Date(now + 62 * 86400000), openDate: new Date(now - 86400000), closeDate: new Date(now + 30 * 86400000), screeningDeadline: new Date(now + 35 * 86400000), reviewDeadline: new Date(now + 45 * 86400000), isPublished: true } });
    await prisma.announcement.create({ data: { type: 'CALL_FOR_ABSTRACTS', title: `Call for abstracts: ${ev.title}`, body: ev.description, eventId: ev.id, publishTo: ev.closeDate } });
  }
  console.log('Seed complete. Demo password for all users: Bjas@2026');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
