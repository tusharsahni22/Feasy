import {
  effectiveFeatures,
  effectiveLimits,
  featureRequiredPlans,
  featureSources,
  getPlan,
  overrideFeatures,
  planCatalogue,
  workspaceState,
} from '../config/plans.js';

/** One recorded SaaS plan payment, serialised for API responses. */
export function planPaymentView(p) {
  const o = typeof p?.toObject === 'function' ? p.toObject() : p || {};
  return {
    id: o._id || null,
    amount: o.amount ?? 0,
    date: o.date || o.createdAt || null,
    method: o.method || 'upi',
    periodFrom: o.periodFrom || null,
    periodTo: o.periodTo || null,
    note: o.note || '',
    recordedBy: o.recordedBy || '',
    createdAt: o.createdAt || null,
  };
}

/** Plan payment history, newest first. */
export function planPaymentsView(tenant) {
  const t = typeof tenant?.toObject === 'function' ? tenant.toObject() : tenant || {};
  return [...(t.planPayments || [])]
    .map(planPaymentView)
    .sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt));
}

/**
 * Full plan picture for a workspace: plan, price, status, expiry,
 * limits, usage, features, domains and payment history.
 * Used by GET /api/tenant/plan (workspace admin, own workspace).
 */
export function tenantPlanView(tenant, { members = 0, staff = 0 } = {}) {
  const t = typeof tenant?.toObject === 'function' ? tenant.toObject() : tenant || {};
  const plan = getPlan(t.plan);
  const expiresAt = t.planExpiresAt ? new Date(t.planExpiresAt) : null;
  const daysLeft = expiresAt
    ? Math.ceil((expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000))
    : null;
  return {
    workspace: { id: t._id, name: t.name, slug: t.slug, businessType: t.businessType },
    plan: plan.id,
    planName: plan.name,
    price: plan.price,
    priceMonthly: plan.price,
    priceYearly: plan.yearlyPrice ?? null,
    currency: plan.currency || 'INR',
    planStatus: t.planStatus || 'active',
    state: workspaceState(t),
    planExpiresAt: t.planExpiresAt || null,
    daysLeft,
    limits: effectiveLimits(t),
    usage: { members, staff },
    features: effectiveFeatures(t),
    featuresOverride: overrideFeatures(t),
    featureSources: featureSources(t),
    featureRequiredPlan: featureRequiredPlans(),
    domains: (t.domains || []).map((d) => ({
      host: d.host,
      type: d.type || 'main',
      verified: Boolean(d.verified),
    })),
    branding: {
      contactPhone: t.branding?.contactPhone || '',
      contactEmail: t.branding?.contactEmail || '',
    },
    planPayments: planPaymentsView(t),
    availablePlans: planCatalogue(),
  };
}
