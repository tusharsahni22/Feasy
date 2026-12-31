import mongoose from 'mongoose';
import Notice from '../models/Notice.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logAudit } from '../services/auditService.js';
import { hasFeature } from '../config/plans.js';

const MAX_NOTICE_DAYS = 90;

/** Strip internal fields from a notice row returned to clients. */
function noticeView(row) {
  const obj = typeof row.toObject === 'function' ? row.toObject() : { ...row };
  delete obj.tenantId;
  delete obj.__v;
  return obj;
}

/** Active (unexpired) notices for a tenant, newest first. */
async function activeNotices(tenantId, extraFilter = {}) {
  const rows = await Notice.find({
    tenantId,
    expiresAt: { $gt: new Date() },
    ...extraFilter,
  })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return rows.map(noticeView);
}

/**
 * GET /api/notices (staff, any role incl. readonly/accountant)
 * Active notices for the staff member's workspace, newest first.
 * Expired notices are filtered on read (TTL deletion can lag).
 */
export const listNotices = asyncHandler(async (req, res) => {
  res.json({ notices: await activeNotices(req.tenantId) });
});

/**
 * POST /api/notices (staff owner/admin/staff)
 * Body: { title, message, audience?, expiresAt }
 * expiresAt is required and must be in the future.
 */
export const createNotice = asyncHandler(async (req, res) => {
  if (!hasFeature(req.tenant, 'notices')) {
    throw new ApiError(403, 'Notices are not included in your current plan. Please upgrade to use notices.');
  }
  const { title, message, audience, expiresAt } = req.body || {};

  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle) throw new ApiError(400, 'Notice title is required');
  if (cleanTitle.length > 120) throw new ApiError(400, 'Notice title must be 120 characters or less');

  const cleanMessage = typeof message === 'string' ? message.trim() : '';
  if (!cleanMessage) throw new ApiError(400, 'Notice message is required');
  if (cleanMessage.length > 2000) throw new ApiError(400, 'Notice message must be 2000 characters or less');

  const cleanAudience =
    audience === undefined || audience === null || audience === ''
      ? 'all'
      : String(audience).trim().toLowerCase();
  if (cleanAudience !== 'all') {
    throw new ApiError(400, "Invalid audience: only 'all' is supported");
  }

  if (expiresAt === undefined || expiresAt === null || expiresAt === '') {
    throw new ApiError(400, 'Notice expiry (expiresAt) is required');
  }
  const expiry = new Date(expiresAt);
  if (Number.isNaN(expiry.getTime())) {
    throw new ApiError(400, 'Please choose a valid expiry date');
  }
  if (expiry <= new Date()) {
    throw new ApiError(400, 'Notice expiry must be in the future');
  }
  if (expiry.getTime() > Date.now() + MAX_NOTICE_DAYS * 24 * 60 * 60 * 1000) {
    throw new ApiError(400, `Notice expiry cannot be more than ${MAX_NOTICE_DAYS} days from now`);
  }

  const notice = await Notice.create({
    tenantId: req.tenantId,
    title: cleanTitle,
    message: cleanMessage,
    audience: cleanAudience,
    expiresAt: expiry,
    createdBy: req.user?._id || null,
  });
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'notice.create', entityType: 'Notice',
    entityId: notice._id, description: `Posted notice "${notice.title}"`,
    changes: { title: notice.title, audience: notice.audience, expiresAt: notice.expiresAt },
    ip: req.ip,
  });
  res.status(201).json({ notice: noticeView(notice) });
});

/**
 * DELETE /api/notices/:id (staff owner/admin/staff) — tenant-scoped.
 */
export const deleteNotice = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new ApiError(404, 'Notice not found');
  }
  const deleted = await Notice.findOneAndDelete({
    _id: req.params.id,
    tenantId: req.tenantId,
  });
  if (!deleted) throw new ApiError(404, 'Notice not found');
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'notice.delete', entityType: 'Notice',
    entityId: deleted._id, description: `Deleted notice "${deleted.title}"`, ip: req.ip,
  });
  res.json({ ok: true, message: 'Notice deleted' });
});

/**
 * GET /api/member/notices (member auth) — active notices for the
 * member's workspace, newest first. Expired filtered on read.
 */
export const listMemberNotices = asyncHandler(async (req, res) => {
  const notices = await activeNotices(req.tenantId, { audience: 'all' });
  // Members don't need who posted it.
  res.json({ notices: notices.map(({ createdBy, ...rest }) => rest) });
});
