import Tenant from '../models/Tenant.js';
import Enquiry from '../models/Enquiry.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { normalizeIndianMobile } from '../utils/memberSecurity.js';
import { createWindowLimiter } from '../utils/rateLimit.js';
import { todayString, parseDateString, addDaysToDateString } from '../utils/dates.js';

// Max 5 enquiry submissions per hour per IP+mobile pair.
const enquiryLimiter = createWindowLimiter({ limit: 5, windowMs: 60 * 60 * 1000 });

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
    status: { $in: ['active', 'trial'] },
  });
  if (!tenant) throw new ApiError(404, 'Workspace not found');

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

  enquiryLimiter.hit(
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
  if (req.query.status) filter.status = req.query.status;
  const enquiries = await Enquiry.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ enquiries: enquiries.map(({ tenantId, __v, ...rest }) => rest) });
});
