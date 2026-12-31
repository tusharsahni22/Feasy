import Student from '../models/Student.js';
import User from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { tenantPlanView } from '../utils/planView.js';

/**
 * GET /api/tenant/plan — workspace admin (owner/admin) sees their own
 * workspace's SaaS plan: price, status, expiry, limits, usage,
 * features, domains and plan payment history. Read-only; plan changes
 * and payment recording happen in Super Admin.
 */
export const getTenantPlan = asyncHandler(async (req, res) => {
  const [members, staff] = await Promise.all([
    Student.countDocuments({ tenantId: req.tenantId }),
    User.countDocuments({ tenantId: req.tenantId, isSuperAdmin: { $ne: true } }),
  ]);
  res.json(tenantPlanView(req.tenant, { members, staff }));
});
