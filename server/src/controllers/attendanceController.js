import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import Attendance from '../models/Attendance.js';
import Student from '../models/Student.js';
import Tenant from '../models/Tenant.js';
import { recordAudit } from '../services/auditService.js';
import { todayString, parseDateString } from '../utils/dates.js';
import { remainingDays } from '../utils/subscription.js';
import { assertCanCheckIn, toggleCheckIn, markPresentCheckIn, membershipWarning } from '../utils/checkin.js';
import { logAudit } from '../services/auditService.js';
import { makeDeskToken, makeGymToken } from '../utils/deskToken.js';
import { assertFeature } from '../middleware/requireFeature.js';
import { isWorkspaceBlocked } from '../config/plans.js';
import {
  esc,
  pinLimiter,
  pinLimiterKey,
  findMemberByIdentifier,
  validPinFormat,
  verifyMemberPin,
  dummyPinCompare,
} from '../utils/memberSecurity.js';

const barcodeFilter = (code) => ({ barcode: new RegExp(`^${esc(code)}$`, 'i') });
// Staff-only convenience: short ID shown in rosters (last chars of Mongo ID).
// Never used by member login or public check-in.
const shortIdFilter = (code) => ({
  $expr: {
    $regexMatch: {
      input: { $toString: '$_id' },
      regex: new RegExp(`${esc(code)}$`, 'i'),
    },
  },
});

function requireDateString(value, field = 'date') {
  if (!parseDateString(value)) throw new ApiError(400, `Invalid ${field}; expected YYYY-MM-DD`);
  return value;
}

/**
 * Scan barcode/RFID or member ID code for check-in / check-out (staff).
 * POST /api/attendance/scan
 */
export const scanAttendance = asyncHandler(async (req, res) => {
  const { code, method = 'barcode', action: requestedAction, force } = req.body || {};
  // Barcode/manual desk attendance is core; QR scanning is plan-gated.
  if (method === 'qr' && !req.user?.isSuperAdmin) assertFeature(req.tenant, 'qrAttendance');
  // 'present'/'checkin' = mark-present only (never toggles checkout).
  // Default (no action) keeps the desk scan toggle behaviour.
  const markPresentOnly =
    req.body?.markPresent === true ||
    ['present', 'checkin', 'check_in', 'mark_present'].includes(String(requestedAction || '').toLowerCase());
  if (typeof code !== 'string' || !code.trim()) {
    throw new ApiError(400, 'Barcode or Member Code is required');
  }
  const queryCode = code.trim();
  const tenantId = req.tenantId;
  const cleanDigits = queryCode.replace(/\D/g, '');
  const phoneVariants = [
    queryCode,
    cleanDigits,
    queryCode.startsWith('+91') ? queryCode.slice(3) : null,
    cleanDigits.length === 10 ? '+91' + cleanDigits : null,
  ].filter(Boolean);

  const filter = {
    tenantId,
    $or: [barcodeFilter(queryCode), shortIdFilter(queryCode), { parentPhone: { $in: phoneVariants } }],
  };
  if (/^[0-9a-fA-F]{24}$/.test(queryCode)) filter.$or.push({ _id: queryCode });

  const matches = await Student.find(filter).populate('classPlan', 'name').limit(2);
  if (matches.length === 0) {
    throw new ApiError(404, `No member found with phone / barcode: "${queryCode}"`);
  }
  if (matches.length > 1) {
    throw new ApiError(409, 'Multiple members match that code. Please use the full member ID.');
  }
  const student = matches[0];

  // Expired/paused/inactive gate: staff must explicitly force (after
  // seeing the warning) instead of silently bypassing check-in rules.
  // Checking OUT is never blocked.
  const warning = membershipWarning(student);
  const todayRow = warning
    ? await Attendance.findOne({ tenantId, studentId: student._id, date: todayString() }).select('checkOut status')
    : null;
  const isCheckingOut = Boolean(todayRow && todayRow.status !== 'absent' && !todayRow.checkOut && !markPresentOnly);
  if (warning && force !== true && !isCheckingOut) {
    const err = new ApiError(403, `${warning.message} Send force:true to mark attendance anyway.`, warning.code);
    err.warning = warning;
    throw err;
  }

  const { action: toggleAction, attendance } = markPresentOnly
    ? await markPresentCheckIn({
        tenantId,
        studentId: student._id,
        method: ['barcode', 'qr', 'manual'].includes(method) ? method : 'manual',
      })
    : await toggleCheckIn({
        tenantId,
        studentId: student._id,
        method: ['barcode', 'qr', 'manual'].includes(method) ? method : 'barcode',
      });
  const action =
    toggleAction === 'in' ? 'checked_in' : toggleAction === 'out' ? 'checked_out' : 'already_checked_in';

  await recordAudit({
    tenantId,
    userId: req.user?._id,
    action: `attendance_${action}`,
    entity: 'Attendance',
    entityId: attendance._id,
    details: { studentName: student.name, barcode: queryCode, action },
    ipAddress: req.ip,
  });

  const daysLeft = remainingDays(student.subscriptionEnd);
  const isExpired = daysLeft !== null && daysLeft < 0;
  const remaining = Math.max(0, daysLeft ?? 0);

  res.json({
    message:
      action === 'checked_in'
        ? `Welcome ${student.name}!`
        : action === 'checked_out'
          ? `Goodbye ${student.name}!`
          : `${student.name} is already checked in just now.`,
    action,
    isExpired,
    warning: warning || null,
    forced: Boolean(warning && force === true),
    remainingDays: remaining,
    student: {
      _id: student._id,
      name: student.name,
      parentPhone: student.parentPhone,
      bloodGroup: student.bloodGroup,
      shiftTiming: student.shiftTiming,
      classPlan: student.classPlan,
      subscriptionEnd: student.subscriptionEnd,
      remainingDays: remaining,
      status: student.status,
    },
    attendance,
  });
});

/**
 * List attendance records for a specific date or student.
 * GET /api/attendance
 */
export const getAttendance = asyncHandler(async (req, res) => {
  const { date = todayString(), studentId } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const tenantId = req.tenantId;

  const filter = { tenantId };
  if (date) filter.date = requireDateString(date);
  if (studentId) filter.studentId = studentId;

  const total = await Attendance.countDocuments(filter);
  const records = await Attendance.find(filter)
    .populate('studentId', 'name barcode shiftTiming')
    .sort({ checkIn: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  // Accurate server-side counts for the whole day (not page math):
  // absent rows are never counted present/inside.
  const summary = await attendanceSummary(tenantId, date);
  res.json({ records, total, page, limit, date, summary });
});

/** Whole-day attendance counts computed server-side (IST date). */
export async function attendanceSummary(tenantId, date) {
  const presentStatuses = ['present', 'late', 'half_day'];
  const [byStatus, insideNow, activeMembers] = await Promise.all([
    Attendance.aggregate([
      { $match: { tenantId, date } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Attendance.countDocuments({
      tenantId, date, status: { $in: presentStatuses },
      $or: [{ checkOut: null }, { checkOut: { $exists: false } }],
    }),
    Student.countDocuments({ tenantId, status: 'active' }),
  ]);
  const counts = Object.fromEntries(byStatus.map((r) => [r._id, r.count]));
  const present = presentStatuses.reduce((sum, st) => sum + (counts[st] || 0), 0);
  return {
    date,
    present,
    late: counts.late || 0,
    halfDay: counts.half_day || 0,
    absent: counts.absent || 0,
    totalRecords: Object.values(counts).reduce((a, b) => a + b, 0),
    insideNow,
    checkedOut: Math.max(0, present - insideNow),
    activeMembers,
    absentMembers: Math.max(0, activeMembers - present),
    attendanceRate: activeMembers > 0 ? Math.min(100, Math.round((present / activeMembers) * 100)) : 0,
  };
}

// GET /api/attendance/summary?date=YYYY-MM-DD
export const getAttendanceSummary = asyncHandler(async (req, res) => {
  const date = requireDateString(req.query.date || todayString());
  res.json(await attendanceSummary(req.tenantId, date));
});

/**
 * Manual check-in / check-out entry (staff). Upserts the single row for
 * that member + IST day instead of creating duplicates.
 * POST /api/attendance/manual
 */
export const manualAttendance = asyncHandler(async (req, res) => {
  const { studentId, date = todayString(), checkIn, checkOut, notes, status, force } = req.body || {};
  const tenantId = req.tenantId;
  if (!studentId) throw new ApiError(400, 'Student ID is required');
  requireDateString(date);
  if (status && !['present', 'absent', 'late', 'half_day'].includes(status)) {
    throw new ApiError(400, 'Invalid attendance status');
  }
  const student = await Student.findOne({ _id: studentId, tenantId })
    .select('_id name status subscriptionEnd');
  if (!student) throw new ApiError(404, 'Member not found in your workspace');
  // Marking present (today, not absent) for expired/paused members needs
  // an explicit force after the warning; backdated/absent entries don't.
  const warning = membershipWarning(student);
  if (warning && force !== true && date === todayString() && (status || 'present') !== 'absent') {
    const err = new ApiError(403, `${warning.message} Send force:true to mark attendance anyway.`, warning.code);
    err.warning = warning;
    throw err;
  }

  const inTime = checkIn ? new Date(checkIn) : new Date();
  const outTime = checkOut ? new Date(checkOut) : undefined;
  if (Number.isNaN(inTime.getTime()) || (outTime && Number.isNaN(outTime.getTime()))) {
    throw new ApiError(400, 'Invalid check-in/out time');
  }
  const duration =
    outTime ? Math.max(0, Math.round((outTime.getTime() - inTime.getTime()) / 60000)) : 0;

  const set = {
    status: status || 'present',
    checkIn: inTime,
    durationMinutes: duration,
    method: 'manual',
    notes: notes || '',
  };
  const update = { $set: set };
  if (outTime) set.checkOut = outTime;
  else update.$unset = { checkOut: '' };

  const attendance = await Attendance.findOneAndUpdate(
    { tenantId, studentId, date },
    update,
    { upsert: true, new: true, runValidators: true }
  );
  await logAudit({
    tenantId, user: req.user, action: 'attendance.manual', entityType: 'Attendance',
    entityId: attendance._id,
    description: `Manually marked ${student.name} ${attendance.status} on ${date}${warning && force === true ? ' (forced: ' + warning.code + ')' : ''}`,
    changes: { student: student.name, date, status: attendance.status, forced: Boolean(warning && force === true) },
    ip: req.ip,
  });
  res.status(201).json({ ...attendance.toObject(), warning: warning || null });
});

/**
 * Bulk mark attendance for selected students on a given date.
 * POST /api/attendance/bulk
 */
export const bulkAttendance = asyncHandler(async (req, res) => {
  const { entries, date = todayString() } = req.body || {};
  const tenantId = req.tenantId;
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new ApiError(400, 'Expected non-empty entries array');
  }
  if (entries.length > 500) throw new ApiError(400, 'Too many entries (max 500)');
  requireDateString(date);

  const ids = entries.map((e) => e?.studentId).filter(Boolean);
  const ownStudents = await Student.find({ _id: { $in: ids }, tenantId })
    .select('_id name status subscriptionEnd').lean();
  const ownIds = new Set(ownStudents.map((s) => String(s._id)));
  const warnings = ownStudents
    .map((s) => ({ studentId: s._id, name: s.name, warning: membershipWarning(s) }))
    .filter((w) => w.warning);

  const results = [];
  for (const item of entries) {
    if (!item?.studentId || !ownIds.has(String(item.studentId))) continue;
    const status = ['present', 'absent', 'late', 'half_day'].includes(item.status)
      ? item.status
      : 'present';
    const inTime = item.checkIn ? new Date(item.checkIn) : new Date();
    const outTime = item.checkOut ? new Date(item.checkOut) : undefined;
    const duration =
      inTime && outTime
        ? Math.max(0, Math.round((outTime.getTime() - inTime.getTime()) / 60000))
        : 0;

    const set = { status, method: 'bulk', notes: item.notes || '' };
    const update = { $set: set };
    if (status === 'absent') {
      set.durationMinutes = 0;
      update.$unset = { checkIn: '', checkOut: '' };
    } else {
      set.checkIn = inTime;
      set.durationMinutes = duration;
      if (outTime) set.checkOut = outTime;
      else update.$unset = { checkOut: '' };
    }
    const record = await Attendance.findOneAndUpdate(
      { tenantId, studentId: item.studentId, date },
      update,
      { upsert: true, new: true, runValidators: true }
    );
    results.push(record);
  }
  await logAudit({
    tenantId, user: req.user, action: 'attendance.bulk', entityType: 'Attendance',
    description: `Bulk-marked attendance for ${results.length} member(s) on ${date}`,
    changes: { date, count: results.length, warnings: warnings.length },
    ip: req.ip,
  });
  res.json({ message: `Attendance saved for ${results.length} students`, records: results, warnings });
});

/**
 * Update / Check out an existing attendance log entry.
 * PATCH /api/attendance/:id/checkout
 */
export const updateCheckOut = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const tenantId = req.tenantId;
  const attendance = await Attendance.findOne({ _id: id, tenantId });
  if (!attendance) throw new ApiError(404, 'Attendance entry not found');

  const outTime = req.body?.checkOut ? new Date(req.body.checkOut) : new Date();
  if (Number.isNaN(outTime.getTime())) throw new ApiError(400, 'Invalid check-out time');
  const diffMinutes = attendance.checkIn
    ? Math.max(0, Math.round((outTime.getTime() - new Date(attendance.checkIn).getTime()) / 60000))
    : 0;
  attendance.checkOut = outTime;
  attendance.durationMinutes = diffMinutes;
  await attendance.save();
  await logAudit({
    tenantId, user: req.user, action: 'attendance.checkout', entityType: 'Attendance',
    entityId: attendance._id,
    description: `Checked out attendance entry for ${attendance.date} (${diffMinutes} min)`,
    changes: { date: attendance.date, durationMinutes: diffMinutes },
    ip: req.ip,
  });
  res.json(attendance);
});

/**
 * Rotating desk-QR payload for staff to display at reception.
 * GET /api/attendance/desk-token (staff auth)
 */
export const getDeskToken = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(makeDeskToken(req.tenant.slug));
});

/**
 * Static printed gym-QR payload + GPS location status for staff.
 * GET /api/attendance/gym-qr (staff auth)
 */
export const getGymQr = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const loc = req.tenant.branding?.location || {};
  const locationSet = loc.lat !== null && loc.lat !== undefined && loc.lng !== null && loc.lng !== undefined;
  res.json({
    ...makeGymToken(req.tenant.slug),
    gymName: req.tenant.name,
    locationSet,
    lat: locationSet ? loc.lat : null,
    lng: locationSet ? loc.lng : null,
    radiusM: Number(loc.radiusM) > 0 ? Number(loc.radiusM) : 150,
  });
});

/**
 * Set gym GPS location (admin stands at the gym). Owner/admin only.
 * PUT /api/attendance/gym-location {lat, lng, radiusM}
 */
export const setGymLocation = asyncHandler(async (req, res) => {
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  const radiusM = req.body?.radiusM === undefined ? 150 : Number(req.body.radiusM);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
    throw new ApiError(400, 'Valid lat/lng are required');
  }
  if (![100, 150, 250].includes(radiusM)) {
    throw new ApiError(400, 'radiusM must be 100, 150 or 250');
  }
  const tenant = await Tenant.findById(req.tenantId);
  if (!tenant) throw new ApiError(404, 'Workspace not found');
  tenant.branding = tenant.branding || {};
  tenant.branding.location = { lat, lng, radiusM };
  tenant.markModified('branding');
  await tenant.save();
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'gym.location.update', entityType: 'Tenant',
    entityId: tenant._id,
    description: `Set gym GPS location (radius ${radiusM}m)`,
    changes: { radiusM, locationSet: true },
    ip: req.ip,
  });
  res.json({ ok: true, locationSet: true, lat, lng, radiusM });
});

async function resolvePublicTenant(slug) {
  const tenant = await Tenant.findOne({ slug: String(slug || '').toLowerCase().trim() });
  if (!tenant || isWorkspaceBlocked(tenant)) throw new ApiError(404, 'Institute/Gym not found');
  return tenant;
}

/**
 * Public Info endpoint for Desk QR code self check-in landing page.
 * GET /api/attendance/public/info/:slug
 */
export const getTenantCheckInInfo = asyncHandler(async (req, res) => {
  const tenant = await resolvePublicTenant(req.params.slug);
  res.json({
    name: tenant.name,
    slug: tenant.slug,
    businessType: tenant.businessType,
    branding: {
      contactPhone: tenant.branding?.contactPhone || '',
      contactEmail: tenant.branding?.contactEmail || '',
      address: tenant.branding?.address || '',
      logoUrl: tenant.branding?.logoUrl || '',
      primaryColor: tenant.branding?.primaryColor || '',
    },
  });
});

/**
 * Public desk self check-in. Requires the member's PIN (same account-level
 * limiter as member login), enforces the active/not-expired/not-paused
 * gate, and returns a minimal response — no phone/blood/diet/subscription
 * data ever leaves this endpoint.
 * POST /api/attendance/public/checkin/:slug {identifier, pin}
 */
export const selfCheckIn = asyncHandler(async (req, res) => {
  const { identifier, pin } = req.body || {};
  if (!validPinFormat(pin)) throw new ApiError(400, 'PIN must be 4 digits');
  if (typeof identifier !== 'string' || !identifier.trim()) {
    throw new ApiError(400, 'Enter your registered phone number or Member ID');
  }
  const tenant = await resolvePublicTenant(req.params.slug);
  assertFeature(tenant, 'qrAttendance');
  const { student } = await findMemberByIdentifier(tenant, identifier.trim());
  const key = pinLimiterKey(tenant, student, identifier);
  pinLimiter.check(key);

  if (!student || !student.memberPinHash) {
    await dummyPinCompare(pin);
    pinLimiter.recordFail(key);
    throw new ApiError(401, 'Invalid mobile / member ID or PIN');
  }
  if (!(await verifyMemberPin(student, pin))) {
    pinLimiter.recordFail(key);
    throw new ApiError(401, 'Invalid mobile / member ID or PIN');
  }
  pinLimiter.clear(key);

  const { action, checkedAt } = await toggleCheckIn({
    tenantId: tenant._id, studentId: student._id, method: 'qr', gateStudent: student,
  });
  res.json({
    ok: true,
    action: action === 'out' ? 'out' : 'in',
    firstName: String(student.name || '').trim().split(/\s+/)[0] || '',
    checkedAt,
    ...(action === 'already' ? { alreadyCheckedIn: true } : {}),
  });
});
