# BJAS – Bhutan Journal of Animal Science
Online Journal & Research Management System for the National Livestock Research Centre (NLRC), Department of Livestock, MoAL.

The system covers four areas:
- **Journal publication:** double-blind peer review through to publication.
- **Research proposals:** review by the LRTC and the LRAC.
- **Symposium abstracts.**
- **Public journal portal.**

All of it runs on a configurable workflow engine, with role-based dashboards and reports.

| Layer | Stack |
|---|---|
| Frontend | React 19, Vite, React Router 7, Tailwind CSS 4, Recharts |
| Backend | Node.js, Express 4, Prisma 6, PostgreSQL |
| Integrations | Bhutan NDI, DCRC and ZESt (adapters with `mock` / `live` modes), SMTP email |

---

## Quick start (development)

Prerequisites: Node 20+ and PostgreSQL 14+.

```bash
npm run install:all                 # install server + client deps
cp server/.env.example server/.env  # then set DATABASE_URL and JWT_SECRET
createdb bjas
npm run setup                       # prisma migrate deploy + seed
npm run dev                         # API on :4000, web on :5173
```

Open http://localhost:5173.

### Demo accounts
The password for every demo account is `Bjas@2026`. Login uses an email OTP as the second factor. In development the OTP is shown on screen, controlled by `DEV_ECHO_OTP=true`.

| Email | Roles |
|---|---|
| admin@bjas.bt | System Admin |
| eic@bjas.bt | Editor-in-Chief, Author, Management |
| ebm@bjas.bt | Editorial Board Member, Reviewer |
| reviewer1@bjas.bt, reviewer2@bjas.bt | Reviewer |
| copyeditor@bjas.bt | Copy Editor |
| publisher@bjas.bt | Publisher, Web Manager |
| author@bjas.bt | Author / Researcher |
| ms@bjas.bt | Member Secretary (NLRC), Committee Member, Author |
| lrac.ms@bjas.bt | LRAC Member Secretary (DoL), Committee Member |
| lrtc.chair@bjas.bt, lrtc.member@bjas.bt, lrac.chair@bjas.bt | Committee Members |
| abstracts@bjas.bt | Abstract Manager, Abstract Committee |
| abstract.chair@bjas.bt | Abstract Committee |
| management@bjas.bt | Management / Chairperson |

**Mock NDI login.** With `NDI_MODE=mock` the NDI popup shows a QR code but there is no real wallet to scan it. To simulate a scan, take the request id from the QR payload (`mock-ndi:<threadId>`) and call:
```bash
curl -X POST http://localhost:4000/api/auth/ndi/mock-fulfil -H 'Content-Type: application/json' \
  -d '{"threadId":"<threadId>","cid":"11000000001"}'
```
The open popup completes within two seconds. CIDs `11000000001` – `11000000006` have accounts. `11000000007` (civil servant, found in ZESt) and `11000000008` (not in ZESt) can be used to try registering with Bhutan NDI. Mock DCRC and ZESt records are in `server/src/integrations/mockData.js`.

### Production
```bash
docker compose up --build        # Postgres + single app container on :4000
docker compose exec app node prisma/seed.js
```
In production the API serves the built client from the same origin. Before going live, set these in the environment:
- `SMTP_*`
- `NDI_MODE=live`, `DCRC_MODE=live` and `ZEST_MODE=live`, plus their URLs
- `DEV_ECHO_OTP=false`
- a strong `JWT_SECRET`
- `AUTH_RATE_LIMIT=30`

---

## Architecture

```
client/                      React SPA
  src/layouts                PublicLayout (portal) · AppLayout (role switcher, notifications)
  src/components             ui.jsx (UI kit) · workflow.jsx (WorkflowActions, IdentityFields, ChartView)
  src/pages/public|auth|app|admin
server/
  prisma/schema.prisma       data model · seed.js (roles, masters, TAT, workflows, demo data)
  src/workflow/engine.js     generic workflow engine
  src/workflow/{manuscript,proposal,abstract}.js   entity adapters, guards, effects
  src/workflow/definitions.js default workflow configuration (seeded into the DB)
  src/routes/*               REST API
  src/services/reports.js    role-based reports · exporter.js (xlsx / pdf / pptx)
  src/jobs/scheduler.js      TAT reminders, escalation, scheduled report emails
  src/integrations/          ndi · dcrc · zest adapters
  scripts/migrate-legacy.js  legacy data migration (validate / load / rollback)
```

### Generic workflow engine (no hard-coded flow)
The workflows live in the database and are edited under **Admin → Workflows**:
- states, with the role that owns each state and its TAT key
- transitions, with allowed roles, requires-remarks, guards, effects and notification targets

The code only supplies:
- **entity adapters**, which work out which *role tokens* a user holds for a record (`owner`, `handler`, `committee:LRTC:MS`, …)
- a registry of named **guards** (validation, e.g. `MS_ASSIGNMENT_VALID`) and **effects** (side effects, e.g. `MS_CREATE_AUTHOR_ACCOUNT`)

Admins can combine guards and effects on any transition. Every transition does the following:
- closes the current task and opens the next one, with a due date counted in working days from the TAT master
- writes the workflow history and the audit trail
- sends notifications

### Turnaround time (TAT)
- All TAT values are set in **Admin → TAT** and are counted in **working days**. Weekly off days and government holidays are configurable.
- A scheduler runs every 15 minutes:
  - it sends a reminder *N* working days before each deadline
  - when the deadline passes, it notifies the assignee and escalates to the configured role
- When *lock on expiry* is enabled for a TAT, no further action is possible once it expires (General BR-4).

### Double-blind review
- Reviewers never receive author fields, and authors never receive reviewer identities. This applies to the API, history, notifications, reports and exports.
- Reviewers only see the *blinded* file that the EIC uploads.
- Uploaded `.docx`, `.xlsx` and `.pptx` files exchanged in review are stripped of identifying metadata (creator, last-modified-by, comment and track-change authors). This supports BR-5.
- Editors who are authors or co-authors of a manuscript lose their editorial permissions on it. If every EIC is conflicted, an Editorial Board Member is assigned as **Interim EIC** automatically.

---

## BRD traceability

| BRD section | Implementation |
|---|---|
| General BR 1 – password reset + MFA | `/auth/forgot`, `/auth/reset` (email OTP); login = password + email OTP; lockout after 5 failures; rate limiting |
| General BR 2 – Save as draft | Manuscripts, proposals, abstracts (DRAFT state, invisible to reviewers/committees) |
| General BR 3/4 – notifications, TAT | `lib/notify.js` (in-app + email, delivery status tracked); `jobs/scheduler.js` |
| General BR 5 – configurable workflow | `workflow/engine.js` + Admin → Workflows |
| 5.1.1 Registration / users | Admin → Users (CID validation via DCRC/ZESt, roles, specialisations); registration requests verified by EIC; generic duplicate message + email to existing holder; deactivation keeps history; role switching |
| 5.1.2 Profile | `/app/profile` – NDI/ZESt fields locked, public/private profile, audit of changes |
| 5.1.2 Journal management | Upload Manuscript wizard (NDI or email-verified guests), checklist/copyright/CoI from masters, EIC screening (claim/escalate), ≥2 reviewers by specialisation, review form, major/minor revision cycles with point-by-point responses, proof-reading & consent, copy editing |
| 5.1.3 Publisher | Volumes/issues, link manuscript by ID/title, editable metadata, citations with form-builder styles, BJAS "cited by" matching, publish → current issue, previous to archive, all users notified |
| 5.1.3 Research proposals | Full form incl. LRED Form 3, MTA, AI declaration; internal (LRTC Chair) vs external (LRAC) routing; versions; endorsement letter from versioned template master |
| 5.1.4 Abstracts | Calls with timeline, extension with reason + notifications, submission window enforced, screening, committee, chair endorsement, accepted list publishing |
| 5.1.5 Public portal | Current issue, archive, search & filters, article view/download counters, cited / cited-by, CMS pages, announcements, responsive |
| 5.1.6 Auth & RBAC | NDI + credentials, roles, module × CRUD permission matrix |
| 5.1.7 Masters | Generic master types/items, hierarchy enforced (Dzongkhag → Gewog → Village), activate/archive, TAT in masters |
| 5.1.8 Reports & dashboards | Role dashboards (pending / approaching / overdue, clickable), role reports with drill-down, exports PDF/Excel/PowerPoint (server) and PNG/SVG (client), export audit, scheduled emailed reports, working-day TAT stats |
| 6 Data requirement | `integrations/dcrc.js`, `zest.js`, `ndi.js` (mock/live) |
| 7 Data migration | `scripts/migrate-legacy.js` – validation against masters, flagged records, `migrated` flag + batch id, per-batch rollback, source untouched |

Out of scope per the BRD (next phase): Conflict-of-Interest module, payments/APC, Crossref integration.

## Legacy data migration
### From the old OJS site (ojs.moal.gov.bt)
The old system runs OJS 3.3 and publishes all issues over OAI-PMH, so the archive can be harvested rather than re-typed. The 2026-12-07 harvest contained 11 issues (Vol 1 2017 to Vol 10 2026, plus a 2022 Special Issue) and 184 articles. Of those, 171 validate cleanly. The other 13 have no page range in OJS and are flagged for manual review.
```bash
cd server
SEED_DEMO_ARTICLES=false npm run db:reset                        # clean DB without the demo issues
node scripts/harvest-ojs.js --out legacy-ojs.json --pdfs legacy-pdfs   # metadata + PDF galleys
node scripts/migrate-legacy.js validate legacy-ojs.json         # dry run, lists flagged records
node scripts/migrate-legacy.js load legacy-ojs.json
```
Then mark the latest issue as current under *Publisher → Volumes*. Old OJS user accounts and passwords are not exposed over OAI and cannot be migrated: users sign in with NDI or register again.

### From spreadsheets / other sources
```bash
cd server
node scripts/migrate-legacy.js validate scripts/legacy-sample.json   # dry run
node scripts/migrate-legacy.js load scripts/legacy-sample.json
node scripts/migrate-legacy.js list
node scripts/migrate-legacy.js rollback <batchId>
```
