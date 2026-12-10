// ─────────────────────────────────────────────────────────────────────────────
// Generic, configurable workflow engine.
//
// Workflow definitions, states, transitions, allowed roles, guards, effects,
// notification targets and TAT keys are all stored in the database
// (WorkflowDefinition / WorkflowState / WorkflowTransition) and editable from
// the admin UI. Code only provides:
//   • entity adapters  – how to load an entity and which "role tokens" a user
//                        holds with respect to it (owner, handler, committee:LRTC:MS …)
//   • guard / effect registries – named, reusable building blocks that a
//                        transition can reference by code.
// ─────────────────────────────────────────────────────────────────────────────
const prisma = require('../lib/prisma');
const { addWorkingDays } = require('../lib/workingDays');
const { notifyUser } = require('../lib/notify');
const { bad, forbidden, notFound } = require('../lib/errors');
const { audit } = require('../lib/audit');

const adapters = {};   // entityType -> adapter
const guards = {};     // code -> async (ctx) => void | throws
const effects = {};    // code -> async (ctx) => void

function registerAdapter(entityType, adapter) { adapters[entityType] = adapter; }
function registerGuard(code, fn, opts = {}) { guards[code] = Object.assign(fn, { visibility: !!opts.visibility }); }
function registerEffect(code, fn, opts = {}) { effects[code] = Object.assign(fn, { phase: opts.phase || 'post' }); }
function registry() { return { guards: Object.keys(guards).sort(), effects: Object.keys(effects).sort(), entityTypes: Object.keys(adapters) }; }

// ── definition cache ─────────────────────────────────────────────────────────
let defCache = { at: 0, byCode: {} };
async function definition(code) {
  if (Date.now() - defCache.at > 30_000) {
    const defs = await prisma.workflowDefinition.findMany({ include: { states: true, transitions: { where: { active: true } } } });
    defCache = { at: Date.now(), byCode: Object.fromEntries(defs.map((d) => [d.code, d])) };
  }
  const def = defCache.byCode[code];
  if (!def) throw new Error(`Workflow ${code} not configured`);
  return def;
}
function invalidateDefinitions() { defCache.at = 0; }

// ── TAT resolution ───────────────────────────────────────────────────────────
function resolveTemplate(tpl, entity) {
  return tpl ? tpl.replace(/\{(\w+)\}/g, (_, k) => entity?.[k] ?? '') : tpl;
}
async function tatFor(key) {
  if (!key) return null;
  return prisma.tatSetting.findFirst({ where: { key, active: true } });
}

// ── role tokens ──────────────────────────────────────────────────────────────
async function tokensFor(adapter, entity, req) {
  if (!req?.user) return new Set();
  const tokens = new Set();
  if (req.activeRole) tokens.add(req.activeRole);
  const ctxTokens = (await adapter.tokens?.(entity, req.user, req.activeRole)) || [];
  ctxTokens.forEach((t) => tokens.add(t));
  // conflict of roles: editorial tokens are stripped if the user is an author on the entity
  if (adapter.isAuthor && (await adapter.isAuthor(entity, req.user))) {
    (adapter.conflictTokens || []).forEach((t) => tokens.delete(t));
    tokens.add('owner-side');
  }
  return tokens;
}

function allowed(transition, tokens) {
  return transition.allowedRoles.some((r) => tokens.has(r));
}

// ── public API ───────────────────────────────────────────────────────────────
async function availableActions(entityType, entity, req) {
  const adapter = adapters[entityType];
  const def = await definition(adapter.workflowCode);
  const tokens = await tokensFor(adapter, entity, req);
  const candidates = def.transitions
    .filter((t) => t.fromState === entity.status && !t.allowedRoles.includes('system') && allowed(t, tokens))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const visible = [];
  for (const t of candidates) {
    let ok = true;
    for (const g of t.guards.filter((x) => guards[x]?.visibility)) {
      try { await guards[g]({ entityType, entity, transition: t, req, user: req?.user, data: {} }); } catch { ok = false; }
    }
    if (ok) visible.push(t);
  }
  const list = visible
    .map((t) => ({ action: t.action, label: t.label, toState: t.toState, requiresRemarks: t.requiresRemarks, guards: t.guards, effects: t.effects }));
  const locked = await isLocked(entityType, entity.id);
  return locked ? list.map((a) => ({ ...a, disabled: true, disabledReason: 'TAT expired – task escalated' })) : list;
}

async function isLocked(entityType, entityId) {
  const task = await prisma.workflowTask.findFirst({ where: { entityType, entityId, closedAt: null }, orderBy: { id: 'desc' } });
  if (!task?.dueAt || task.dueAt > new Date() || !task.tatKey) return false;
  const tat = await tatFor(task.tatKey);
  return !!tat?.lockOnExpiry;
}

/**
 * Perform a transition.
 * @param {object} p
 * @param {string} p.entityType  MANUSCRIPT | PROPOSAL | ABSTRACT
 * @param {number} p.entityId
 * @param {string} p.action      transition action code
 * @param {object} p.req         express request (user, activeRole) – omit with system:true
 * @param {string} [p.remarks]
 * @param {object} [p.data]      action payload passed to guards/effects
 * @param {boolean} [p.system]   system-initiated transition (e.g. all reviews received)
 */
async function transition({ entityType, entityId, action, req, remarks, data = {}, system = false }) {
  const adapter = adapters[entityType];
  if (!adapter) throw new Error(`Unknown entity type ${entityType}`);
  const def = await definition(adapter.workflowCode);
  let entity = await adapter.load(entityId);
  if (!entity) throw notFound();

  const t = def.transitions.find((x) => x.fromState === entity.status && x.action === action);
  if (!t) throw bad(`Action "${action}" is not available while the record is in status "${entity.status}"`);

  if (system) {
    if (!t.allowedRoles.includes('system')) throw forbidden('System transition not permitted');
  } else {
    const tokens = await tokensFor(adapter, entity, req);
    if (!allowed(t, tokens)) throw forbidden();
    if (await isLocked(entityType, entityId)) throw forbidden('The turnaround time for this stage has expired; no further action is possible. The task has been escalated.');
  }
  if (t.requiresRemarks && !String(remarks || '').trim()) throw bad('Remarks are required for this action');

  const ctx = { entityType, entity, transition: t, req, user: req?.user, activeRole: req?.activeRole, remarks, data, adapter, def };
  for (const g of t.guards) {
    if (!guards[g]) throw new Error(`Guard ${g} not registered`);
    await guards[g](ctx);
  }

  // "pre" effects mutate the entity before the state change (e.g. assign reviewers)
  for (const e of t.effects.filter((x) => effects[x]?.phase === 'pre')) await effects[e](ctx);

  const fromState = entity.status;
  const toState = t.toState;
  const selfLoop = fromState === toState;

  await prisma.$transaction(async (tx) => {
    if (!selfLoop) {
      await tx[adapter.model].update({ where: { id: entityId }, data: { status: toState, ...(ctx.entityPatch || {}) } });
      await tx.workflowTask.updateMany({ where: { entityType, entityId, closedAt: null }, data: { closedAt: new Date(), closedById: req?.user?.id || null, outcome: action } });
    } else if (ctx.entityPatch) {
      await tx[adapter.model].update({ where: { id: entityId }, data: ctx.entityPatch });
    }
    await tx.workflowHistory.create({
      data: { entityType, entityId, fromState, toState, action, actorId: req?.user?.id || null, actorRole: system ? 'SYSTEM' : req?.activeRole, remarks: remarks || null, data: ctx.historyData || undefined },
    });
  });

  entity = await adapter.load(entityId);
  ctx.entity = entity;

  if (!selfLoop) await openTaskForState(entityType, entity, def, adapter);

  for (const e of t.effects.filter((x) => effects[x]?.phase !== 'pre')) {
    if (!effects[e]) throw new Error(`Effect ${e} not registered`);
    await effects[e](ctx);
  }

  await sendTransitionNotifications(ctx);
  if (req) await audit(req, `WORKFLOW:${action}`, { entityType, entityId, before: { status: fromState }, after: { status: toState }, meta: { remarks } });
  return adapter.load(entityId);
}

async function openTaskForState(entityType, entity, def, adapter) {
  const state = def.states.find((s) => s.code === entity.status);
  if (!state || state.isFinal || !state.assigneeRole) return null;
  const tatKey = resolveTemplate(state.tatKey, entity);
  const tat = await tatFor(tatKey);
  let dueAt = tat ? await addWorkingDays(new Date(), tat.workingDays) : null;
  const override = await adapter.dueOverride?.(entity, state.code);
  if (override && (!dueAt || override < dueAt)) dueAt = override;
  const assigneeUserId = (await adapter.resolveAssignee?.(entity, state.assigneeRole)) ?? null;
  return prisma.workflowTask.create({
    data: { entityType, entityId: entity.id, state: entity.status, assigneeRole: state.assigneeRole, assigneeUserId, tatKey: tat ? tatKey : null, dueAt },
  });
}

// notifyTargets: owner | role:<CODE> | committee:<C>:<ROLE|ALL> | reviewers | handler | copyeditors | publishers | assignee
async function sendTransitionNotifications(ctx) {
  const { transition: t, adapter, entity, remarks } = ctx;
  if (!t.notifyTargets?.length) return;
  const userIds = new Set();
  for (const target of t.notifyTargets) {
    const ids = (await adapter.resolveTargets?.(entity, target)) || [];
    ids.filter(Boolean).forEach((id) => userIds.add(id));
  }
  if (ctx.user) userIds.delete(ctx.user.id);
  const def = ctx.def;
  const state = def.states.find((s) => s.code === entity.status);
  const ref = adapter.reference(entity);
  for (const id of userIds) {
    const forOwner = await adapter.isOwnerUser?.(entity, id);
    const stateLabel = forOwner ? state?.publicLabel || state?.label : state?.label;
    // remarks are included; actor identity is never included (double-blind)
    const body = `${ref}\n\nAction: ${t.label}\nCurrent status: ${stateLabel}${remarks ? `\nRemarks: ${remarks}` : ''}`;
    await notifyUser(id, { title: `${ref} – ${stateLabel}`, body, link: adapter.link(entity) });
  }
  // guest submitters (no account yet) are reached by email
  if (t.notifyTargets.includes('owner') && adapter.guestEmail) {
    const email = await adapter.guestEmail(entity);
    if (email) {
      const { notifyEmail } = require('../lib/notify');
      await notifyEmail(email, { title: `${ref} – ${state?.publicLabel || state?.label}`, body: `${ref}\n\nCurrent status: ${state?.publicLabel || state?.label}${remarks ? `\nRemarks: ${remarks}` : ''}`, link: adapter.link(entity) });
    }
  }
}

async function history(entityType, entityId) {
  return prisma.workflowHistory.findMany({ where: { entityType, entityId }, orderBy: { createdAt: 'asc' } });
}

module.exports = {
  registerAdapter, registerGuard, registerEffect, registry,
  transition, availableActions, history, openTaskForState, definition, invalidateDefinitions, adapters,
};
