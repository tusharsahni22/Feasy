import { Router } from 'express';
import { createEnquiry } from '../controllers/enquiryController.js';
import Tenant from '../models/Tenant.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { effectiveFeatures, isWorkspaceBlocked } from '../config/plans.js';

const router = Router();

router.post('/enquiry/:slug', createEnquiry);

/**
 * GET /api/public/host-workspace
 * Resolve the workspace for a custom domain from the request Host
 * (req.hostname, proxy-aware). `?host=` overrides for local testing /
 * preview links — it only ever returns public branding. A leading
 * "www." is tried both ways so apex/www registrations both resolve.
 * Returns { slug, name, type, businessType, branding, plan, features }
 * where type is the domain type ('main' landing | 'admin').
 * 404 when no workspace owns the host; 403 when it is suspended/expired.
 *
 * Note: this endpoint is the domain-resolution mechanism — the client
 * calls it on load for non-platform hosts. No server middleware rewrites
 * tenant context from Host; staff/member APIs stay slug/token scoped.
 */
router.get(
  '/host-workspace',
  asyncHandler(async (req, res) => {
    const raw = String(req.query.host || req.hostname || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .split('/')[0]
      .split(':')[0]
      .replace(/\.$/, '');
    if (!raw) throw new ApiError(404, 'Workspace not found for this domain');

    const candidates = raw.startsWith('www.')
      ? [raw, raw.slice(4)]
      : [raw, `www.${raw}`];
    const tenant = await Tenant.findOne({ 'domains.host': { $in: candidates } });
    if (!tenant) throw new ApiError(404, 'Workspace not found for this domain');

    const domain =
      candidates
        .map((host) => (tenant.domains || []).find((d) => d.host === host))
        .find(Boolean) || {};
    if (isWorkspaceBlocked(tenant)) {
      throw new ApiError(403, 'This workspace is inactive');
    }
    const workspace = {
      slug: tenant.slug,
      name: tenant.name,
      type: domain.type || 'main',
      host: domain.host || raw,
      businessType: tenant.businessType,
      branding: { ...(tenant.branding?.toObject?.() || tenant.branding || {}), location: undefined },
      plan: tenant.plan || 'growth',
      planStatus: tenant.planStatus || 'active',
      features: effectiveFeatures(tenant),
    };
    res.json({ ...workspace, workspace });
  })
);

export default router;
