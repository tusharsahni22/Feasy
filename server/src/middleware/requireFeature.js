import { ApiError } from '../utils/ApiError.js';
import { featureLabel, hasFeature, requiredPlanFor } from '../config/plans.js';

/**
 * 403 FEATURE_LOCKED error for a feature the workspace's plan does not
 * include and Super Admin has not override-unlocked.
 * Shape: { code:'FEATURE_LOCKED', feature, requiredPlan:{id,name}|null, message }
 */
export function featureLockedError(feature) {
  const requiredPlan = requiredPlanFor(feature);
  const label = featureLabel(feature);
  return new ApiError(
    403,
    requiredPlan
      ? `${label} is not included in your current plan. Upgrade to ${requiredPlan.name} to use ${label.toLowerCase()}.`
      : `${label} is not enabled for this workspace.`,
    'FEATURE_LOCKED',
    { feature, requiredPlan }
  );
}

/** Throw FEATURE_LOCKED unless the tenant effectively has the feature. */
export function assertFeature(tenant, feature) {
  if (!hasFeature(tenant, feature)) throw featureLockedError(feature);
}

/**
 * Route middleware: hard-gate by effective feature (plan OR super-admin
 * override). Requires req.tenant (staff requireAuth / member
 * requireMember set it). Super admins are exempt so platform access is
 * never blocked by a client workspace's plan.
 */
export const requireFeature = (feature) => (req, res, next) => {
  if (req.user?.isSuperAdmin) return next();
  if (!hasFeature(req.tenant, feature)) throw featureLockedError(feature);
  next();
};
