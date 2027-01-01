import Tenant from '../models/Tenant.js';
import Enquiry from '../models/Enquiry.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { normalizeIndianMobile } from '../utils/memberSecurity.js';
import { createWindowLimiter } from '../utils/rateLimit.js';
import { todayString, parseDateString, addDaysToDateString } from '../utils/dates.js';
import { logAudit } from '../services/auditService.js';
import { isWorkspaceBlocked } from '../config/plans.js';
import { assertFeature } from '../middleware/requireFeature.js';

// Max 5 enquiry submissions per hour per IP+mobile pair.
const enquiryLimiter = createWindowLimiter({ limit: 5, windowMs: 60 * 60 * 1000 });
const enquiryIpLimiter = createWindowLimiter({ limit: 20, windowMs: 60 * 60 * 1000 });

function validateName(name) {
  if (typeof name !== 'string') throw new ApiError(400, 'Please enter your name');
  const trimmed = name.trim().replace(/\s+/g, ' ');
  // Letters (incl. common Indic scripts), spaces, dots, apostrophes, hyphens.
  if (trimmed.length < 2 || trimmed.length > 80 || !/^[\p{L}][\p{L}\s.'-]*$/u.test(trimmed)) {
    throw new ApiError(400, 'Please enter a valid name');
  }
  return trimmed;
}

function validateTime(time) {
  if (typeof time !== 'string' || !time.trim()) {
    throw new ApiError(400, 'Please choose a preferred time');
  }
  const t = time.trim();
  const ok =
    /^([01]\d|2[0-3]):[0-5]\d$/.test(t) || // 24h HH:MM
    /^(1[0-2]|0?[1-9]):[0-5]\d\s?[AaPp][Mm]$/.test(t); // 12h h:MM AM/PM
  if (!ok) throw new ApiError(400, 'Please choose a valid time');
  return t;
}

/**
 * POST /api/public/enquiry/:slug {name, mobile, goal, date, time, message}
 * Saves a tenant-scoped lead. 404 for unknown/inactive workspace.
 */
export const createEnquiry = asyncHandler(async (req, res) => {
  const tenant = await Tenant.findOne({
    slug: String(req.params.slug || '').toLowerCase().trim(),
  });
  // Unknown or blocked (suspended/expired) workspace: same 404 as before
  // so the public form does not leak workspace state.
  if (!tenant || isWorkspaceBlocked(tenant)) throw new ApiError(404, 'Workspace not found');
  // Public submit is gated too: locked enquiries/landing lead capture
  // must not collect leads the workspace cannot see or manage.
  assertFeature(tenant, 'enquiries');

  const { name, mobile, goal, date, time, message } = req.body || {};
  const cleanName = validateName(name);
  const cleanMobile = normalizeIndianMobile(mobile);
  if (!cleanMobile) {
    throw new ApiError(400, 'Please enter a valid 10-digit mobile number');
  }
  if (typeof date !== 'string' || !parseDateString(date)) {
    throw new ApiError(400, 'Please choose a valid date');
  }
  const today = todayString(); // IST
  if (date < today) throw new ApiError(400, 'Please choose today or a future date');
  if (date > addDaysToDateString(today, 365)) {
    throw new ApiError(400, 'Please choose a date within the next year');
  }
  const cleanTime = validateTime(time);
  const cleanGoal = typeof goal === 'string' ? goal.trim().slice(0, 80) : '';
  const cleanMessage = typeof message === 'string' ? message.trim().slice(0, 1000) : '';

  enquiryIpLimiter.hit(`enquiry-ip:${req.ip}`); enquiryLimiter.hit(
    `enquiry:${tenant.slug}:${req.ip}:${cleanMobile}`,
    'Too many enquiries from this number. Please try again later.'
  );

  await Enquiry.create({
    tenantId: tenant._id,
    name: cleanName,
    mobile: cleanMobile,
    goal: cleanGoal,
    date,
    time: cleanTime,
    message: cleanMessage,
    source: 'landing',
  });
  res.status(201).json({ ok: true });
});

/**
 * GET /api/enquiries (staff) — newest leads for the staff member's workspace.
 */
export const listEnquiries = asyncHandler(async (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  const filter = { tenantId: req.tenantId };
  if (req.query.status) {
    if (!['new', 'contacted', 'converted', 'closed'].includes(req.query.status)) {
      throw new ApiError(400, 'Invalid enquiry status filter');
    }
    filter.status = req.query.status;
  }
  const [enquiries, grouped] = await Promise.all([
    Enquiry.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
    Enquiry.aggregate([
      { $match: { tenantId: req.tenantId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);
  const counts = { new: 0, contacted: 0, converted: 0, closed: 0 };
  for (const row of grouped) if (row._id in counts) counts[row._id] = row.count;
  res.json({
    enquiries: enquiries.map(({ tenantId, __v, ...rest }) => rest),
    counts,
    total: Object.values(counts).reduce((a, b) => a + b, 0),
  });
});

const ENQUIRY_STATUSES = ['new', 'contacted', 'converted', 'closed'];
const STAFF_SOURCES = ['staff', 'walkin', 'phone', 'whatsapp', 'referral'];

/**
 * POST /api/enquiries (staff) — log a walk-in/phone lead. Source is
 * recorded as staff-side (not 'landing') and the public rate limit does
 * not apply. Date/time default to today/now IST when omitted.
 */
export const createStaffEnquiry = asyncHandler(async (req, res) => {
  assertFeature(req.tenant, 'enquiries');
  const { name, goal, date, time, message, source, status } = req.body || {};
  const mobile = req.body?.mobile || req.body?.phone;
  const cleanName = validateName(name);
  const cleanMobile = normalizeIndianMobile(mobile);
  if (!cleanMobile) throw new ApiError(400, 'Please enter a valid 10-digit mobile number');

  const cleanDate = date === undefined || date === '' ? todayString() : date;
  if (typeof cleanDate !== 'string' || !parseDateString(cleanDate)) {
    throw new ApiError(400, 'Please choose a valid date');
  }
  let cleanTime;
  if (time === undefined || time === '') {
    const now = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    cleanTime = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`;
  } else {
    cleanTime = validateTime(time);
  }
  if (status !== undefined && !ENQUIRY_STATUSES.includes(status)) {
    throw new ApiError(400, `status must be one of: ${ENQUIRY_STATUSES.join(', ')}`);
  }

  const enquiry = await Enquiry.create({
    tenantId: req.tenantId,
    name: cleanName,
    mobile: cleanMobile,
    goal: typeof goal === 'string' ? goal.trim().slice(0, 80) : '',
    date: cleanDate,
    time: cleanTime,
    message: typeof message === 'string' ? message.trim().slice(0, 1000) : '',
    status: status || 'new',
    source: STAFF_SOURCES.includes(source) ? source : 'staff',
  });
  const { tenantId, __v, ...rest } = enquiry.toObject();
  res.status(201).json({ enquiry: rest });
});

/**
 * PATCH /api/enquiries/:id (staff) {status} — move a lead through
 * new -> contacted -> converted/closed so the badge can clear.
 */
export const updateEnquiryStatus = asyncHandler(async (req, res) => {
  const { status } = req.body || {};
  if (!ENQUIRY_STATUSES.includes(status)) {
    throw new ApiError(400, `status must be one of: ${ENQUIRY_STATUSES.join(', ')}`);
  }
  const enquiry = await Enquiry.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!enquiry) throw new ApiError(404, 'Enquiry not found');
  const before = enquiry.status;
  enquiry.status = status;
  await enquiry.save();
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'enquiry.status',
    entityType: 'Enquiry', entityId: enquiry._id,
    description: `Enquiry from ${enquiry.name}: ${before} -> ${status}`,
    changes: { before, after: status }, ip: req.ip,
  });
  const { tenantId, __v, ...rest } = enquiry.toObject();
  res.json({ enquiry: rest });
});
