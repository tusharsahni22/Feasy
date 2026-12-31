/**
 * Feasy SaaS plans (Super Admin). Prices are monthly, INR.
 * A tenant's `features` map / `limits` override these plan defaults;
 * a null limit means unlimited.
 */

export const FEATURES = [
  'landing',
  'memberApp',
  'qrAttendance',
  'gpsCheckin',
  'notices',
  'enquiries',
  'diet',
  'discounts',
  'reminders',
  'whatsapp',
  'reports',
  'audit',
  'customDomain',
  'doorUnlock',
  'multiBranch',
  'whiteLabel',
];

const STARTER_FEATURES = ['landing', 'memberApp', 'whatsapp'];
const GROWTH_FEATURES = [
  ...STARTER_FEATURES,
  'qrAttendance',
  'gpsCheckin',
  'notices',
  'enquiries',
  'reports',
];
const PRO_FEATURES = [
  ...GROWTH_FEATURES,
  'diet',
  'discounts',
  'reminders',
  'audit',
  'customDomain',
];

export const PLANS = {
  starter: {
    id: 'starter',
    name: 'Starter',
    price: 499,
    yearlyPrice: 4999,
    currency: 'INR',
    interval: 'month',
    limits: { maxMembers: 100, maxStaff: 2 },
    features: STARTER_FEATURES,
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    price: 999,
    yearlyPrice: 9999,
    currency: 'INR',
    interval: 'month',
    limits: { maxMembers: 300, maxStaff: 5 },
    features: GROWTH_FEATURES,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    price: 1999,
    yearlyPrice: 19999,
    currency: 'INR',
    interval: 'month',
    limits: { maxMembers: 1000, maxStaff: 15 },
    features: PRO_FEATURES,
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise',
    price: 3999,
    yearlyPrice: 39999,
    currency: 'INR',
    interval: 'month',
    limits: { maxMembers: null, maxStaff: null },
    features: [...FEATURES],
  },
};

export const PLAN_IDS = Object.keys(PLANS);
export const PLAN_STATUSES = ['trial', 'active', 'expired', 'suspended'];
export const DEFAULT_PLAN = 'growth';

/** Plan definition for an id, falling back to the default plan. */
export function getPlan(plan) {
  return PLANS[plan] || PLANS[DEFAULT_PLAN];
}

/** Feature ids included in a plan (array of strings). */
export function planFeatures(plan) {
  return [...getPlan(plan).features];
}

function featureOverrides(tenant) {
  const raw = tenant?.features;
  if (!raw) return {};
  if (raw instanceof Map) return Object.fromEntries(raw);
  if (typeof raw.toObject === 'function') return raw.toObject();
  return raw;
}

/**
 * Effective features for a tenant as a { feature: boolean } map covering
 * every known feature: plan defaults with tenant overrides applied.
 */
export function effectiveFeatures(tenant) {
  const included = new Set(planFeatures(tenant?.plan));
  const overrides = featureOverrides(tenant);
  const out = {};
  for (const feature of FEATURES) {
    out[feature] =
      typeof overrides[feature] === 'boolean' ? overrides[feature] : included.has(feature);
  }
  return out;
}

export function hasFeature(tenant, feature) {
  return Boolean(effectiveFeatures(tenant)[feature]);
}

/**
 * Effective limits: tenant.limits override (when set, incl. explicit
 * values) wins over the plan limit. null = unlimited. Note a tenant
 * limit cannot express "unlimited override" over a capped plan — set
 * a large number, or move the tenant to enterprise.
 */
export function effectiveLimits(tenant) {
  const plan = getPlan(tenant?.plan);
  const pick = (key) => {
    const override = tenant?.limits?.[key];
    return override === undefined || override === null ? plan.limits[key] : override;
  };
  return { maxMembers: pick('maxMembers'), maxStaff: pick('maxStaff') };
}

/**
 * A workspace is blocked when suspended (legacy `status` or planStatus),
 * expired, or past its planExpiresAt. Super admins are exempt at the
 * auth layer so they can always get in to unsuspend/renew.
 */
export function isWorkspaceBlocked(tenant, now = new Date()) {
  if (!tenant) return true;
  if (tenant.status === 'suspended') return true;
  if (tenant.planStatus === 'suspended' || tenant.planStatus === 'expired') return true;
  if (tenant.planExpiresAt && new Date(tenant.planExpiresAt) <= now) return true;
  return false;
}

/** Coarse lifecycle bucket for reporting: active | trial | expired | suspended. */
export function workspaceState(tenant, now = new Date()) {
  if (!tenant) return 'suspended';
  if (tenant.status === 'suspended' || tenant.planStatus === 'suspended') return 'suspended';
  if (
    tenant.planStatus === 'expired' ||
    (tenant.planExpiresAt && new Date(tenant.planExpiresAt) <= now)
  ) {
    return 'expired';
  }
  if (tenant.planStatus === 'trial' || tenant.status === 'trial') return 'trial';
  return 'active';
}

/** Serialisable plan catalogue for GET /api/super/plans. */
export function planCatalogue() {
  return PLAN_IDS.map((id) => {
    const plan = PLANS[id];
    return {
      ...plan,
      limits: { ...plan.limits },
      maxMembers: plan.limits.maxMembers,
      maxStaff: plan.limits.maxStaff,
      features: [...plan.features],
      featureMap: Object.fromEntries(FEATURES.map((f) => [f, plan.features.includes(f)])),
    };
  });
}
