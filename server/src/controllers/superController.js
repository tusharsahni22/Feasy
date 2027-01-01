import bcrypt from 'bcryptjs';
import dns from 'node:dns/promises';
import mongoose from 'mongoose';
import Tenant from '../models/Tenant.js';
import User from '../models/User.js';
import Student from '../models/Student.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { EMAIL_RE } from '../utils/validate.js';
import { logAudit } from '../services/auditService.js';
import { planPaymentsView } from '../utils/planView.js';
import { createWorkspace } from './authController.js';
import {
  FEATURES,
  PLANS,
  PLAN_IDS,
  PLAN_STATUSES,
  effectiveFeatures,
  effectiveLimits,
  featureRequiredPlans,
  featureSources,
  getPlan,
  overrideFeatures,
  planFeatures,
  isWorkspaceBlocked,
  planCatalogue,
  workspaceState,
} from '../config/plans.js';

/**
 * Platform Super Admin API (/api/super/*). Every route sits behind
 * requireAuth + requireSuperAdmin (see routes/superRoutes.js).
 * Password hashes are never returned.
 */

export const CNAME_TARGET = 'teamironchamps.in';
const BUSINESS_TYPES = ['education', 'gym', 'library', 'general'];
const ADMIN_ROLES = ['owner', 'admin', 'accountant', 'staff', 'readonly'];

// '' clears the phone; otherwise digits with optional +/spaces/dashes,
// 7-15 digits total (E.164-ish). Returns the trimmed value to store.
function cleanPhone(raw) {
  if (typeof raw !== 'string') throw new ApiError(400, 'Phone must be text');
  const phone = raw.trim();
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (!/^[+\d][\d\s()-]*$/.test(phone) || digits.length < 7 || digits.length > 15) {
    throw new ApiError(400, 'Enter a valid phone number (7-15 digits, optional +country code)');
  }
  return phone;
}
const BRANDING_FIELDS = ['primaryColor', 'contactPhone', 'contactEmail', 'address', 'logoUrl', 'receiptHeader'];
// The superadmin's own seeded home workspace is the platform tenant, not
// a client workspace: exclude it from every Super Admin list/count.
// Explicit slug covers existing DBs where isPlatform was never set.
export const PLATFORM_SLUG = 'feasy-main';
export const clientTenantFilter = { slug: { $ne: PLATFORM_SLUG }, isPlatform: { $ne: true } };
export const isPlatformTenant = (t) => Boolean(t) && (t.slug === PLATFORM_SLUG || t.isPlatform === true);

// ---------- validation helpers ----------

export function normalizeHostname(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0]
    .replace(/\.$/, '');
}

export function validateHostname(raw) {
  const host = normalizeHostname(raw);
  const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
  if (
    host.length < 4 ||
    host.length > 253 ||
    !new RegExp(`^${label}(\\.${label})+$`).test(host) ||
    !/\.[a-z]{2,}$/.test(host)
  ) {
    throw new ApiError(400, 'A valid domain name is required (e.g. gym.example.com)');
  }
  return host;
}

// Tolerated aliases from clients using slightly different feature names.
const FEATURE_ALIASES = {
  landingPage: 'landing',
  gpsCheckIn: 'gpsCheckin',
  dietPlans: 'diet',
  whatsappTemplates: 'whatsapp',
  auditLogs: 'audit',
};

function cleanFeatures(input, field = 'features') {
  if (input === undefined) return undefined;
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError(400, `${field} must be an object of feature -> boolean`);
  }
  const out = {};
  for (const [rawKey, value] of Object.entries(input)) {
    const key = FEATURE_ALIASES[rawKey] || rawKey;
    // 'apiAccess' has no plan feature yet; store the override as-is.
    if (!FEATURES.includes(key) && key !== 'apiAccess') {
      throw new ApiError(400, `Unknown feature "${key}". Valid: ${FEATURES.join(', ')}`);
    }
    if (typeof value !== 'boolean') {
      throw new ApiError(400, `${field}.${key} must be true or false`);
    }
    out[key] = value;
  }
  return out;
}

/**
 * Resolve the persisted override-unlock map for a workspace from its
 * current state plus optional patches, against the (possibly new) plan:
 *  - starts from the pre-patch overrides (incl. legacy features-true
 *    beyond the OLD plan), so a plan change preserves overrides;
 *  - legacy `features` patch: true beyond the new plan => unlock,
 *    false => remove the unlock (plan features stay on regardless);
 *  - `featuresOverride` patch: true => unlock, false => remove.
 * Returns only the true entries (what gets persisted). apiAccess has no
 * plan feature and is handled separately in the legacy map.
 */
function resolveFeaturesOverride({ currentOverrides, plan, featuresPatch, overridePatch }) {
  const included = new Set(planFeatures(plan));
  const out = { ...currentOverrides };
  for (const [key, value] of Object.entries(featuresPatch || {})) {
    if (key === 'apiAccess') continue;
    if (value === true && !included.has(key)) out[key] = true;
    if (value === false) delete out[key];
  }
  for (const [key, value] of Object.entries(overridePatch || {})) {
    if (key === 'apiAccess') continue;
    if (value === true) out[key] = true;
    else delete out[key];
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v === true));
}

function cleanLimits(input) {
  if (input === undefined) return undefined;
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError(400, 'limits must be an object {maxMembers, maxStaff}');
  }
  const out = {};
  for (const key of ['maxMembers', 'maxStaff']) {
    if (input[key] === undefined) continue;
    if (input[key] === null || input[key] === '') {
      out[key] = null; // fall back to plan limit
      continue;
    }
    const n = Number(input[key]);
    if (!Number.isInteger(n) || n < 0 || n > 1000000) {
      throw new ApiError(400, `limits.${key} must be a non-negative integer or null`);
    }
    out[key] = n;
  }
  return out;
}

function cleanBranding(input) {
  if (input === undefined) return undefined;
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError(400, 'branding must be an object');
  }
  const out = {};
  for (const field of BRANDING_FIELDS) {
    if (input[field] === undefined) continue;
    if (typeof input[field] !== 'string' || input[field].length > 2048) {
      throw new ApiError(400, `branding.${field} must be text of 2048 characters or less`);
    }
    out[field] = input[field].trim();
  }
  if (out.contactEmail && !EMAIL_RE.test(out.contactEmail)) {
    throw new ApiError(400, 'branding.contactEmail must be a valid email address');
  }
  if (out.primaryColor && !/^#[0-9a-fA-F]{3,8}$/.test(out.primaryColor)) {
    throw new ApiError(400, 'branding.primaryColor must be a hex colour like #E5A93C');
  }
  return out;
}

function cleanPlanFields(body) {
  const out = {};
  if (body.plan !== undefined) {
    if (!PLAN_IDS.includes(body.plan)) {
      throw new ApiError(400, `plan must be one of: ${PLAN_IDS.join(', ')}`);
    }
    out.plan = body.plan;
  }
  if (body.planStatus !== undefined) {
    if (!PLAN_STATUSES.includes(body.planStatus)) {
      throw new ApiError(400, `planStatus must be one of: ${PLAN_STATUSES.join(', ')}`);
    }
    out.planStatus = body.planStatus;
  }
  if (body.planExpiresAt !== undefined) {
    if (body.planExpiresAt === null || body.planExpiresAt === '') {
      out.planExpiresAt = null;
    } else {
      const date = new Date(body.planExpiresAt);
      if (Number.isNaN(date.getTime())) {
        throw new ApiError(400, 'planExpiresAt must be a valid date or null');
      }
      out.planExpiresAt = date;
    }
  }
  return out;
}

async function assertDomainFree(host, exceptTenantId = null) {
  const clash = await Tenant.findOne({ 'domains.host': host }).select('_id name slug').lean();
  if (clash && String(clash._id) !== String(exceptTenantId || '')) {
    throw new ApiError(409, `Domain "${host}" is already assigned to workspace "${clash.name}" (${clash.slug})`);
  }
  return clash;
}

async function loadWorkspace(id) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Workspace not found');
  const tenant = await Tenant.findById(id);
  if (!tenant) throw new ApiError(404, 'Workspace not found');
  return tenant;
}

// ---------- views ----------

function adminView(u) {
  return {
    id: u._id,
    _id: u._id,
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    role: u.role,
    status: u.status,
    disabled: u.status !== 'active',
    isActive: u.status === 'active',
    isSuperAdmin: Boolean(u.isSuperAdmin),
    createdAt: u.createdAt,
    joinedAt: u.createdAt,
    updatedAt: u.updatedAt,
    lastLoginAt: u.lastLoginAt || null,
    gateId: u.gateId || '', gateEnabled: Boolean(u.gateEnabled), gatePinSet: Boolean(u.gatePinHash),
  };
}

function workspaceView(tenant, { members = 0, staff = 0, owner = null } = {}) {
  const t = typeof tenant.toObject === 'function' ? tenant.toObject() : tenant;
  const overridesRaw =
    t.features instanceof Map ? Object.fromEntries(t.features) : t.features || {};
  const featuresOverride = overrideFeatures(t);
  const features = {
    ...effectiveFeatures(t),
    ...(typeof overridesRaw.apiAccess === 'boolean' ? { apiAccess: overridesRaw.apiAccess } : {}),
  };
  for (const [alias, canonical] of Object.entries(FEATURE_ALIASES)) {
    features[alias] = features[canonical];
  }
  const limits = effectiveLimits(t);
  const domains = (t.domains || []).map((d) => ({
    id: d._id,
    host: d.host,
    type: d.type || 'main',
    verified: Boolean(d.verified),
    addedAt: d.addedAt || null,
  }));
  return {
    id: t._id,
    _id: t._id,
    name: t.name,
    slug: t.slug,
    businessType: t.businessType,
    currency: t.currency,
    status: t.status,
    state: workspaceState(t),
    blocked: isWorkspaceBlocked(t),
    plan: t.plan || 'growth',
    planName: getPlan(t.plan).name,
    planPrice: getPlan(t.plan).price,
    planStatus: t.planStatus || 'active',
    planExpiresAt: t.planExpiresAt || null,
    planYearlyPrice: getPlan(t.plan).yearlyPrice ?? null,
    planPayments: planPaymentsView(t),
    features,
    featuresOverride,
    featureOverrides: featuresOverride,
    featureSources: featureSources(t),
    featureRequiredPlan: featureRequiredPlans(),
    limits,
    limitOverrides: {
      maxMembers: t.limits?.maxMembers ?? null,
      maxStaff: t.limits?.maxStaff ?? null,
    },
    domains,
    branding: t.branding || {},
    members,
    membersCount: members,
    memberCount: members,
    staff,
    staffCount: staff,
    owner: owner ? {
      id: owner._id, _id: owner._id, name: owner.name, email: owner.email,
      phone: owner.phone || '', role: owner.role || 'owner',
      status: owner.status || 'active', disabled: owner.status !== 'active',
      isActive: owner.status === 'active',
      createdAt: owner.createdAt || null, joinedAt: owner.createdAt || null,
      updatedAt: owner.updatedAt || null, lastLoginAt: owner.lastLoginAt || null,
    } : null,
    ownerName: owner?.name || '',
    ownerEmail: owner?.email || '',
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

async function countsFor(tenantIds) {
  const [memberRows, staffRows, owners] = await Promise.all([
    Student.aggregate([
      { $match: { tenantId: { $in: tenantIds } } },
      { $group: { _id: '$tenantId', count: { $sum: 1 } } },
    ]),
    User.aggregate([
      { $match: { tenantId: { $in: tenantIds }, isSuperAdmin: { $ne: true } } },
      { $group: { _id: '$tenantId', count: { $sum: 1 } } },
    ]),
    User.find({ tenantId: { $in: tenantIds }, role: 'owner', isSuperAdmin: { $ne: true } })
      .select('name email phone tenantId role status createdAt updatedAt lastLoginAt')
      .sort({ createdAt: 1 })
      .lean(),
  ]);
  const members = new Map(memberRows.map((r) => [String(r._id), r.count]));
  const staff = new Map(staffRows.map((r) => [String(r._id), r.count]));
  const ownerByTenant = new Map();
  for (const owner of owners) {
    if (!ownerByTenant.has(String(owner.tenantId))) ownerByTenant.set(String(owner.tenantId), owner);
  }
  return { members, staff, ownerByTenant };
}

async function enrichedWorkspace(tenant) {
  const { members, staff, ownerByTenant } = await countsFor([tenant._id]);
  return workspaceView(tenant, {
    members: members.get(String(tenant._id)) || 0,
    staff: staff.get(String(tenant._id)) || 0,
    owner: ownerByTenant.get(String(tenant._id)) || null,
  });
}

async function auditSuper(req, tenant, action, description, changes = null) {
  await logAudit({
    tenantId: tenant._id,
    user: req.user,
    action,
    entityType: 'Tenant',
    entityId: tenant._id,
    description,
    changes,
    ip: req.ip,
  });
  if (String(req.tenantId) !== String(tenant._id)) {
    await logAudit({
      tenantId: req.tenantId,
      user: req.user,
      action,
      entityType: 'Tenant',
      entityId: tenant._id,
      description: `[Super Admin] ${description}`,
      changes,
      ip: req.ip,
    });
  }
}

// ---------- endpoints ----------

// GET /api/super/overview
export const getOverview = asyncHandler(async (req, res) => {
  const tenants = await Tenant.find(clientTenantFilter).lean();
  const now = new Date();
  const in30d = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const workspaces = { total: tenants.length, active: 0, trial: 0, expired: 0, suspended: 0 };
  const planMix = Object.fromEntries(PLAN_IDS.map((id) => [id, 0]));
  let mrr = 0; // active workspaces only
  let mrrTrial = 0;
  const expiringSoon = [];

  for (const tenant of tenants) {
    const state = workspaceState(tenant, now);
    workspaces[state] += 1;
    const plan = PLANS[tenant.plan] ? tenant.plan : 'growth';
    planMix[plan] += 1;
    if (state === 'active') mrr += PLANS[plan].price;
    if (state === 'trial') mrrTrial += PLANS[plan].price;
    if (
      tenant.planExpiresAt &&
      new Date(tenant.planExpiresAt) > now &&
      new Date(tenant.planExpiresAt) <= in30d &&
      state !== 'suspended'
    ) {
      expiringSoon.push({
        id: tenant._id,
        name: tenant.name,
        slug: tenant.slug,
        plan,
        planStatus: tenant.planStatus || 'active',
        planExpiresAt: tenant.planExpiresAt,
        daysLeft: Math.ceil((new Date(tenant.planExpiresAt) - now) / (24 * 60 * 60 * 1000)),
      });
    }
  }
  expiringSoon.sort((a, b) => new Date(a.planExpiresAt) - new Date(b.planExpiresAt));

  // Needs attention: expired/suspended first, then expiring/trial-ending
  // within 30 days, soonest first. Real plan state only.
  const needsAttention = [];
  for (const tenant of tenants) {
    const state = workspaceState(tenant, now);
    const expiresAt = tenant.planExpiresAt ? new Date(tenant.planExpiresAt) : null;
    const daysLeft = expiresAt ? Math.ceil((expiresAt - now) / (24 * 60 * 60 * 1000)) : null;
    let reason = null;
    if (state === 'suspended') reason = 'suspended';
    else if (state === 'expired') reason = 'expired';
    else if (daysLeft !== null && daysLeft <= 30) reason = state === 'trial' ? 'trial-ending' : 'expiring';
    if (!reason) continue;
    needsAttention.push({
      id: tenant._id,
      name: tenant.name,
      slug: tenant.slug,
      plan: PLANS[tenant.plan] ? tenant.plan : 'growth',
      planStatus: tenant.planStatus || 'active',
      state,
      reason,
      planExpiresAt: tenant.planExpiresAt || null,
      daysLeft,
    });
  }
  const reasonRank = { suspended: 0, expired: 1, expiring: 2, 'trial-ending': 2 };
  needsAttention.sort(
    (a, b) =>
      reasonRank[a.reason] - reasonRank[b.reason] ||
      (a.daysLeft ?? Number.MAX_SAFE_INTEGER) - (b.daysLeft ?? Number.MAX_SAFE_INTEGER)
  );

  // Recent plan payments + last-6-months collected revenue (IST months),
  // from tenant planPayments across client (non-platform) workspaces.
  const allPayments = [];
  for (const tenant of tenants) {
    for (const payment of tenant.planPayments || []) {
      const when = payment.date || payment.createdAt;
      if (!when || !(Number(payment.amount) > 0)) continue;
      allPayments.push({
        id: payment._id || null,
        workspaceId: tenant._id,
        workspaceName: tenant.name,
        slug: tenant.slug,
        amount: Number(payment.amount),
        date: when,
        method: payment.method || 'upi',
        periodFrom: payment.periodFrom || null,
        periodTo: payment.periodTo || null,
        note: payment.note || '',
      });
    }
  }
  allPayments.sort((a, b) => new Date(b.date) - new Date(a.date));
  const recentPayments = allPayments.slice(0, 8);
  const istMonth = (d) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit',
    }).formatToParts(new Date(d));
    const get = (t) => Number(parts.find((x) => x.type === t)?.value);
    return { year: get('year'), month: get('month') };
  };
  const revenueBars = [];
  {
    const cur = istMonth(now);
    for (let back = 5; back >= 0; back -= 1) {
      const idx = cur.year * 12 + (cur.month - 1) - back;
      const year = Math.floor(idx / 12);
      const month = (idx % 12) + 1;
      const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-IN', {
        month: 'short', timeZone: 'UTC',
      });
      revenueBars.push({ year, month, label, amount: 0, count: 0 });
    }
    const byKey = new Map(revenueBars.map((b) => [`${b.year}-${b.month}`, b]));
    for (const payment of allPayments) {
      const { year, month } = istMonth(payment.date);
      const bar = byKey.get(`${year}-${month}`);
      if (bar) { bar.amount += payment.amount; bar.count += 1; }
    }
  }
  const collectedThisMonth = revenueBars[revenueBars.length - 1]?.amount || 0;

  const clientIds = tenants.map((t) => t._id);
  const totalMembers = await Student.countDocuments({ tenantId: { $in: clientIds } });
  const totalStaff = await User.countDocuments({ tenantId: { $in: clientIds }, isSuperAdmin: { $ne: true } });
  const overview = {
    workspaces,
    totalWorkspaces: workspaces.total,
    totalMembers,
    totalStaff,
    mrr,
    mrrActive: mrr,
    mrrTrial,
    currency: 'INR',
    expiringSoon,
    expiring: expiringSoon,
    activeWorkspaces: workspaces.active,
    trialWorkspaces: workspaces.trial,
    expiredWorkspaces: workspaces.expired,
    suspendedWorkspaces: workspaces.suspended,
    planMix,
    needsAttention,
    recentPayments,
    revenueBars,
    collectedThisMonth,
    cnameTarget: CNAME_TARGET,
  };
  res.json({ overview, ...overview });
});

// GET /api/super/plans
export const getPlans = asyncHandler(async (req, res) => {
  res.json({ plans: planCatalogue(), features: FEATURES });
});

// GET /api/super/workspaces
export const listWorkspaces = asyncHandler(async (req, res) => {
  const tenants = await Tenant.find(clientTenantFilter).sort({ createdAt: 1 }).lean();
  const { members, staff, ownerByTenant } = await countsFor(tenants.map((t) => t._id));
  const workspaces = tenants.map((t) =>
    workspaceView(t, {
      members: members.get(String(t._id)) || 0,
      staff: staff.get(String(t._id)) || 0,
      owner: ownerByTenant.get(String(t._id)) || null,
    })
  );
  res.json({ workspaces });
});

// POST /api/super/workspaces
// {name|orgName, slug?, businessType, plan, planStatus, planExpiresAt,
//  ownerName|name, ownerEmail|email, ownerPassword|password, phone?,
//  domain? | domains?, features?, limits?, branding?}
export const createSuperWorkspace = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const orgName = body.orgName || body.workspaceName || body.name;
  // `name` doubles as owner name only when orgName was given separately.
  const ownerName = body.ownerName || (body.orgName || body.workspaceName ? body.name : undefined);
  const ownerEmail = body.ownerEmail || body.email;
  const ownerPassword = body.ownerPassword || body.password;

  const planFields = cleanPlanFields(body);
  const features = cleanFeatures(body.features);
  const featuresOverridePatch = cleanFeatures(body.featuresOverride, 'featuresOverride');
  const featuresOverride = resolveFeaturesOverride({
    currentOverrides: {},
    plan: planFields.plan,
    featuresPatch: features,
    overridePatch: featuresOverridePatch,
  });
  // Legacy map keeps only apiAccess (no plan feature yet).
  const legacyFeatures =
    features?.apiAccess !== undefined || featuresOverridePatch?.apiAccess !== undefined
      ? { apiAccess: featuresOverridePatch?.apiAccess ?? features.apiAccess }
      : undefined;
  const limits = cleanLimits(body.limits);
  const branding = cleanBranding(body.branding);

  let domains;
  const rawDomains = body.domains || (body.domain ? [{ host: body.domain, type: body.domainType || 'main' }] : undefined);
  if (rawDomains !== undefined) {
    if (!Array.isArray(rawDomains)) throw new ApiError(400, 'domains must be an array');
    domains = [];
    for (const entry of rawDomains) {
      const host = validateHostname(typeof entry === 'string' ? entry : entry?.host);
      const type = typeof entry === 'object' && entry?.type ? entry.type : 'main';
      if (!['main', 'admin'].includes(type)) {
        throw new ApiError(400, "domain type must be 'main' or 'admin'");
      }
      if (domains.some((d) => d.host === host)) {
        throw new ApiError(400, `Duplicate domain "${host}"`);
      }
      await assertDomainFree(host);
      domains.push({ host, type, verified: false, addedAt: new Date() });
    }
  }

  const { tenant, user } = await createWorkspace(
    {
      orgName,
      slug: body.slug,
      name: ownerName,
      email: ownerEmail,
      password: ownerPassword,
      phone: body.phone || body.ownerPhone,
      businessType: body.businessType,
      ...planFields,
      ...(legacyFeatures !== undefined ? { features: legacyFeatures } : {}),
      ...(Object.keys(featuresOverride).length ? { featuresOverride } : {}),
      ...(limits !== undefined ? { limits } : {}),
      ...(domains !== undefined ? { domains } : {}),
      ...(branding !== undefined ? { branding } : {}),
    },
    { actor: req.user, ip: req.ip }
  );

  const workspace = await enrichedWorkspace(tenant);
  res.status(201).json({ ok: true, workspace, ...workspace, owner: adminView(user) });
});

// GET /api/super/workspaces/:id
export const getWorkspace = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  const admins = await User.find({ tenantId: tenant._id, isSuperAdmin: { $ne: true } })
    .select('-passwordHash -gatePinHash')
    .sort({ createdAt: 1 })
    .lean();
  const workspace = await enrichedWorkspace(tenant);
  res.json({ workspace, ...workspace, admins: admins.map(adminView) });
});

// PATCH /api/super/workspaces/:id
// {name, businessType, plan, planStatus, planExpiresAt, features,
//  limits, branding{name?, primaryColor, contactPhone, contactEmail,
//  address, logoUrl}}
export const updateWorkspace = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  const body = req.body || {};
  const changes = {};
  // Capture overrides against the OLD plan before any plan change, so a
  // plan change preserves them (incl. legacy unlocks the new plan would
  // otherwise absorb and a later downgrade would lose).
  const currentOverrides = Object.fromEntries(
    Object.entries(overrideFeatures(tenant)).filter(([, v]) => v === true)
  );

  const newName = body.name ?? body.branding?.name;
  if (newName !== undefined) {
    if (typeof newName !== 'string' || !newName.trim() || newName.trim().length > 120) {
      throw new ApiError(400, 'name must be text of 120 characters or less');
    }
    changes.name = { before: tenant.name, after: newName.trim() };
    tenant.name = newName.trim();
  }
  if (body.businessType !== undefined) {
    if (!BUSINESS_TYPES.includes(body.businessType)) {
      throw new ApiError(400, `businessType must be one of: ${BUSINESS_TYPES.join(', ')}`);
    }
    changes.businessType = { before: tenant.businessType, after: body.businessType };
    tenant.businessType = body.businessType;
  }
  for (const [key, value] of Object.entries(cleanPlanFields(body))) {
    changes[key] = { before: tenant[key] ?? null, after: value };
    tenant[key] = value;
  }
  const features = cleanFeatures(body.features);
  const featuresOverridePatch = cleanFeatures(body.featuresOverride, 'featuresOverride');
  // Every Super Admin patch persists the normalised override map (legacy
  // features-true unlocks migrate here; no DB migration script needed)
  // and clears the legacy map except apiAccess. Plan features are always
  // on and cannot be switched off by either patch shape.
  const resolvedOverride = resolveFeaturesOverride({
    currentOverrides,
    plan: tenant.plan,
    featuresPatch: features,
    overridePatch: featuresOverridePatch,
  });
  tenant.featuresOverride = resolvedOverride;
  const legacyRaw =
    tenant.features instanceof Map ? Object.fromEntries(tenant.features) : tenant.features || {};
  const apiAccess = featuresOverridePatch?.apiAccess ?? features?.apiAccess ?? legacyRaw.apiAccess;
  tenant.features = typeof apiAccess === 'boolean' ? { apiAccess } : {};
  if (features !== undefined) changes.features = features;
  if (featuresOverridePatch !== undefined) changes.featuresOverride = featuresOverridePatch;
  changes.resolvedFeaturesOverride = resolvedOverride;
  const limits = cleanLimits(body.limits);
  if (limits !== undefined) {
    // A limit equal to the (possibly just-changed) plan limit is stored
    // as null = "use plan limit", so later plan changes propagate.
    for (const key of ['maxMembers', 'maxStaff']) {
      if (limits[key] !== undefined && limits[key] === getPlan(tenant.plan).limits[key]) {
        limits[key] = null;
      }
    }
    tenant.limits = {
      maxMembers: tenant.limits?.maxMembers ?? null,
      maxStaff: tenant.limits?.maxStaff ?? null,
      ...limits,
    };
    changes.limits = limits;
  }
  const branding = cleanBranding(body.branding);
  if (branding !== undefined) {
    for (const [key, value] of Object.entries(branding)) tenant.branding[key] = value;
    changes.branding = branding;
  }

  await tenant.save();
  await auditSuper(
    req, tenant, 'super.workspace.update',
    `Super Admin updated workspace "${tenant.name}" (${tenant.slug})`, changes
  );
  const workspace = await enrichedWorkspace(tenant);
  res.json({ ok: true, workspace, ...workspace });
});

// POST /api/super/workspaces/:id/suspend | /activate
export const suspendWorkspace = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  if (tenant.isPlatform) throw new ApiError(400, 'Platform workspace cannot be modified this way');
  tenant.planStatus = 'suspended'; // status synced by Tenant hook
  await tenant.save();
  await auditSuper(req, tenant, 'super.workspace.suspend', `Super Admin suspended workspace "${tenant.name}" (${tenant.slug})`);
  const workspace = await enrichedWorkspace(tenant);
  res.json({ ok: true, workspace, ...workspace });
});

export const activateWorkspace = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  tenant.planStatus = 'active';
  // Activating an already-past expiry would leave it blocked; clear a
  // past expiry so activate actually unblocks (renew via PATCH date).
  if (tenant.planExpiresAt && new Date(tenant.planExpiresAt) <= new Date()) {
    tenant.planExpiresAt = null;
  }
  await tenant.save();
  await auditSuper(req, tenant, 'super.workspace.activate', `Super Admin activated workspace "${tenant.name}" (${tenant.slug})`);
  const workspace = await enrichedWorkspace(tenant);
  res.json({ ok: true, workspace, ...workspace });
});

// POST /api/super/workspaces/:id/plan-payments
// {amount, date?, method?, periodFrom?, periodTo?, note?,
//  extendExpiry?} — records a SaaS plan payment; by default extends
// planExpiresAt to periodTo when periodTo is given.
export const recordPlanPayment = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  if (tenant.isPlatform) throw new ApiError(400, 'Platform workspace cannot be modified this way');
  const body = req.body || {};
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) {
    throw new ApiError(400, 'amount must be a positive number');
  }
  const method = String(body.method || 'upi').toLowerCase();
  if (!['upi', 'cash', 'card', 'bank'].includes(method)) {
    throw new ApiError(400, 'method must be one of: upi, cash, card, bank');
  }
  const parseDate = (value, field) => {
    if (value === undefined || value === null || value === '') return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) throw new ApiError(400, `${field} must be a valid date`);
    return d;
  };
  const date = parseDate(body.date, 'date') || new Date();
  const periodFrom = parseDate(body.periodFrom, 'periodFrom');
  let periodTo = parseDate(body.periodTo, 'periodTo');
  if (periodTo && typeof body.periodTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.periodTo)) {
    periodTo = new Date(`${body.periodTo}T18:29:59.000Z`); // 23:59:59 IST
  }
  const idem = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim().slice(0, 128) : '';
  if (idem && (tenant.planPayments || []).some((x) => x.note === `idem:${idem}`)) {
    const workspace = await enrichedWorkspace(tenant);
    return res.status(200).json({ ok: true, idempotentReplay: true, workspace, ...workspace });
  }
  if (periodFrom && periodTo && periodTo < periodFrom) {
    throw new ApiError(400, 'periodTo must be on or after periodFrom');
  }
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
  tenant.planPayments = tenant.planPayments || [];
  tenant.planPayments.push({
    amount,
    date,
    method,
    periodFrom,
    periodTo,
    note: idem ? `idem:${idem}${note ? ` ${note}` : ''}` : note,
    recordedBy: req.user?.email || req.user?.name || '',
    createdAt: new Date(),
  });
  const extend = body.extendExpiry !== false && body.extendExpiry !== 'false';
  if (extend && periodTo) {
    // Never shorten paid time: expiry only moves forward.
    const cur = tenant.planExpiresAt ? new Date(tenant.planExpiresAt) : null;
    if (!cur || periodTo > cur) tenant.planExpiresAt = periodTo;
    if (['expired', 'trial'].includes(tenant.planStatus) && tenant.planExpiresAt > new Date()) tenant.planStatus = 'active';
  }
  await tenant.save();
  await auditSuper(
    req, tenant, 'super.workspace.plan_payment',
    `Super Admin recorded plan payment of ${amount} for workspace "${tenant.name}" (${tenant.slug})`,
    { amount, method, periodFrom, periodTo }
  );
  const workspace = await enrichedWorkspace(tenant);
  res.status(201).json({ ok: true, workspace, ...workspace });
});

// GET /api/super/workspaces/:id/admins
export const listAdmins = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  const admins = await User.find({ tenantId: tenant._id, isSuperAdmin: { $ne: true } })
    .select('-passwordHash -gatePinHash')
    .sort({ createdAt: 1 })
    .lean();
  res.json({ admins: admins.map(adminView) });
});

// POST /api/super/workspaces/:id/admins {name, email, password, role, phone}
export const createAdmin = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  const { name, email, password, role, phone } = req.body || {};

  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
    throw new ApiError(400, 'Full name is required (120 characters or less)');
  }
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
    throw new ApiError(400, 'A valid email address is required');
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new ApiError(400, 'Password must be between 8 and 128 characters');
  }
  if (role !== undefined && !ADMIN_ROLES.includes(role)) {
    throw new ApiError(400, `role must be one of: ${ADMIN_ROLES.join(', ')}`);
  }
  const cleanPhoneValue = phone === undefined ? '' : cleanPhone(phone);

  const { maxStaff } = effectiveLimits(tenant);
  if (maxStaff !== null) {
    const staffCount = await User.countDocuments({ tenantId: tenant._id });
    if (staffCount >= maxStaff) {
      throw new ApiError(
        403,
        `Plan limit reached: this workspace allows ${maxStaff} staff on the ${getPlan(tenant.plan).name} plan. Upgrade the plan or raise the limit.`
      );
    }
  }

  const normalizedEmail = email.toLowerCase().trim();
  if (await User.findOne({ email: normalizedEmail }).select('_id')) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const user = await User.create({
    tenantId: tenant._id,
    name: name.trim(),
    email: normalizedEmail,
    passwordHash: await bcrypt.hash(password, await bcrypt.genSalt(10)),
    phone: cleanPhoneValue,
    role: role || 'admin',
    status: 'active',
  });
  await auditSuper(
    req, tenant, 'super.admin.create',
    `Super Admin added ${user.role} ${user.name} (${user.email}) to "${tenant.name}"`,
    { role: user.role, email: user.email }
  );
  res.status(201).json({ ok: true, admin: adminView(user) });
});

async function loadAdmin(tenant, userId) {
  if (!mongoose.isValidObjectId(userId)) throw new ApiError(404, 'Admin not found in this workspace');
  const user = await User.findOne({ _id: userId, tenantId: tenant._id });
  if (!user) throw new ApiError(404, 'Admin not found in this workspace');
  if (user.isSuperAdmin) throw new ApiError(403, 'Super admin account cannot be managed from a workspace');
  return user;
}

// PATCH /api/super/workspaces/:id/admins/:userId {name, email, role, status, phone}
export const updateAdmin = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  const target = await loadAdmin(tenant, req.params.userId);
  const { name, email, role, phone } = req.body || {};
  let { status } = req.body || {};
  if (status === undefined) {
    if (typeof req.body?.disabled === 'boolean') status = req.body.disabled ? 'inactive' : 'active';
    else if (typeof req.body?.isActive === 'boolean') status = req.body.isActive ? 'active' : 'inactive';
    else if (typeof req.body?.active === 'boolean') status = req.body.active ? 'active' : 'inactive';
  }
  const before = { name: target.name, email: target.email, phone: target.phone || '', role: target.role, status: target.status };

  if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 120)) {
    throw new ApiError(400, 'Name must be text of 120 characters or less');
  }
  if (role !== undefined && !ADMIN_ROLES.includes(role)) {
    throw new ApiError(400, `role must be one of: ${ADMIN_ROLES.join(', ')}`);
  }
  if (status !== undefined && !['active', 'inactive'].includes(status)) {
    throw new ApiError(400, "status must be 'active' or 'inactive'");
  }
  const cleanPhoneValue = phone === undefined ? undefined : cleanPhone(phone);
  let normalizedEmail;
  if (email !== undefined) {
    if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
      throw new ApiError(400, 'A valid email address is required');
    }
    normalizedEmail = email.toLowerCase().trim();
    if (normalizedEmail !== target.email) {
      const clash = await User.findOne({ email: normalizedEmail, _id: { $ne: target._id } }).select('_id');
      if (clash) throw new ApiError(409, 'An account with this email already exists');
    }
  }
  if (target.isSuperAdmin) {
    throw new ApiError(400, 'The super admin account cannot be edited from a workspace');
  }
  if (status === 'inactive' && String(target._id) === String(req.user._id)) {
    throw new ApiError(400, 'You cannot deactivate your own account');
  }
  // Never leave a workspace without an active owner.
  const losingOwner =
    target.role === 'owner' &&
    target.status === 'active' &&
    ((role !== undefined && role !== 'owner') || status === 'inactive');
  if (losingOwner) {
    const otherOwners = await User.countDocuments({
      tenantId: tenant._id, role: 'owner', status: 'active', _id: { $ne: target._id },
    });
    if (otherOwners === 0) {
      throw new ApiError(400, 'Cannot demote or deactivate the only active owner of this workspace');
    }
  }

  if (name !== undefined) target.name = name.trim();
  if (normalizedEmail !== undefined && normalizedEmail !== target.email) {
    target.email = normalizedEmail;
    // Login ID changed: revoke sessions issued to the old identity.
    target.tokenVersion = (target.tokenVersion || 0) + 1;
  }
  if (role !== undefined) target.role = role;
  if (status !== undefined) {
    target.status = status;
    if (status === 'inactive') target.tokenVersion = (target.tokenVersion || 0) + 1;
  }
  if (cleanPhoneValue !== undefined) target.phone = cleanPhoneValue;
  await target.save();

  await auditSuper(
    req, tenant, 'super.admin.update',
    `Super Admin updated ${target.name} (${target.email}) in "${tenant.name}"`,
    { before, after: { name: target.name, email: target.email, phone: target.phone || '', role: target.role, status: target.status } }
  );
  res.json({ ok: true, admin: adminView(target) });
});

// POST /api/super/workspaces/:id/admins/:userId/reset-password {password}
export const resetAdminPassword = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  const target = await loadAdmin(tenant, req.params.userId);
  let password = req.body?.password || req.body?.newPassword;
  let generated = false;
  if (password === undefined || password === null || password === '') {
    // No password supplied: generate a temporary one and return it once
    // to the super admin to pass on (never stored in plain text).
    const { randomBytes } = await import('node:crypto');
    password = `Feasy-${randomBytes(6).toString('base64url')}`;
    generated = true;
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new ApiError(400, 'Password must be between 8 and 128 characters');
  }
  target.passwordHash = await bcrypt.hash(password, await bcrypt.genSalt(10));
  target.tokenVersion = (target.tokenVersion || 0) + 1; // revoke their JWTs
  await target.save();
  await auditSuper(
    req, tenant, 'super.admin.password.reset',
    `Super Admin reset password for ${target.name} (${target.email}) in "${tenant.name}"; sessions revoked`
  );
  res.json({
    ok: true,
    message: 'Password reset. Their existing sessions were signed out.',
    ...(generated ? { password, tempPassword: password } : {}),
  });
});

// POST /api/super/workspaces/:id/admins/:userId/gate-pin {pin}
export const setAdminGatePin = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  const target = await loadAdmin(tenant, req.params.userId);
  const { ensureGateId } = await import('./gateController.js');
  const { validPinFormat, isTrivialPin } = await import('../utils/memberSecurity.js');
  const pin = req.body?.pin;
  if (!validPinFormat(pin)) throw new ApiError(400, 'Gate PIN must be 4 digits');
  if (isTrivialPin(pin)) throw new ApiError(400, 'That PIN is too easy to guess.');
  await ensureGateId(target);
  target.gatePinHash = await bcrypt.hash(String(pin), 10);
  target.gatePinSetAt = new Date(); target.gateEnabled = true;
  await target.save();
  await auditSuper(req, tenant, 'super.admin.gate_pin.set', `Super Admin set gate PIN for ${target.name} (${target.gateId})`);
  res.json({ ok: true, admin: adminView(target) });
});

// POST /api/super/workspaces/:id/domains {host, type}
export const addDomain = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  const host = validateHostname(req.body?.host || req.body?.domain);
  const type = req.body?.type || 'main';
  if (!['main', 'admin'].includes(type)) {
    throw new ApiError(400, "type must be 'main' or 'admin'");
  }
  if ((tenant.domains || []).some((d) => d.host === host)) {
    throw new ApiError(409, `Domain "${host}" is already on this workspace`);
  }
  await assertDomainFree(host, tenant._id);
  tenant.domains.push({ host, type, verified: false, addedAt: new Date() });
  await tenant.save();
  await auditSuper(
    req, tenant, 'super.domain.add',
    `Super Admin added domain ${host} (${type}) to "${tenant.name}"`, { host, type }
  );
  const domain = tenant.domains.find((d) => d.host === host);
  res.status(201).json({
    ok: true,
    domain: { id: domain._id, host: domain.host, type: domain.type, verified: domain.verified, addedAt: domain.addedAt },
    cnameTarget: CNAME_TARGET,
    instructions: `Create a CNAME record for ${host} pointing to ${CNAME_TARGET}, then verify.`,
    workspace: await enrichedWorkspace(tenant),
  });
});

// DELETE /api/super/workspaces/:id/domains/:host
export const removeDomain = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  const host = normalizeHostname(decodeURIComponent(req.params.host || ''));
  const before = (tenant.domains || []).length;
  tenant.domains = (tenant.domains || []).filter((d) => d.host !== host);
  if (tenant.domains.length === before) throw new ApiError(404, 'Domain not found on this workspace');
  await tenant.save();
  await auditSuper(
    req, tenant, 'super.domain.remove',
    `Super Admin removed domain ${host} from "${tenant.name}"`, { host }
  );
  res.json({ ok: true, workspace: await enrichedWorkspace(tenant) });
});

// POST /api/super/workspaces/:id/domains/:host/verify
// Verified when the host resolves at all (CNAME/A/AAAA); the response
// also reports whether the CNAME actually points at the platform.
export const verifyDomain = asyncHandler(async (req, res) => {
  const tenant = await loadWorkspace(req.params.id);
  const host = normalizeHostname(decodeURIComponent(req.params.host || ''));
  const domain = (tenant.domains || []).find((d) => d.host === host);
  if (!domain) throw new ApiError(404, 'Domain not found on this workspace');

  const settle = async (fn) => {
    try {
      return await fn();
    } catch {
      return [];
    }
  };
  const [cname, a, aaaa] = await Promise.all([
    settle(() => dns.resolveCname(host)),
    settle(() => dns.resolve4(host)),
    settle(() => dns.resolve6(host)),
  ]);
  const records = { cname, a, aaaa };
  const verified = cname.length > 0 || a.length > 0 || aaaa.length > 0;
  const pointsToTarget = cname.some(
    (target) => normalizeHostname(target) === CNAME_TARGET
  );

  domain.verified = verified;
  await tenant.save();
  await auditSuper(
    req, tenant, 'super.domain.verify',
    `Super Admin verified domain ${host} for "${tenant.name}": ${verified ? 'resolves' : 'does not resolve'}`,
    { host, verified, pointsToTarget }
  );
  res.json({
    ok: true,
    host,
    type: domain.type,
    verified,
    pointsToTarget,
    records,
    cnameTarget: CNAME_TARGET,
    requiredRecord: { type: 'CNAME', name: host, value: CNAME_TARGET },
    checkedAt: new Date().toISOString(),
    workspace: await enrichedWorkspace(tenant),
  });
});
