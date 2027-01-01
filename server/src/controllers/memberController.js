import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import Student from '../models/Student.js';
import Tenant from '../models/Tenant.js';
import Attendance from '../models/Attendance.js';
import Payment from '../models/Payment.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { MEMBER_COOKIE, parseCookies } from '../middleware/memberAuth.js';
import {
  pinLimiter,
  pinLimiterKey,
  findMemberByIdentifier,
  validPinFormat,
  isTrivialPin,
  verifyMemberPin,
  dummyPinCompare,
} from '../utils/memberSecurity.js';
import { verifyDeskToken, verifyGymToken, haversineMeters } from '../utils/deskToken.js';
import { assertCanCheckIn, toggleCheckIn } from '../utils/checkin.js';
import { todayString } from '../utils/dates.js';
import { remainingDays } from '../utils/subscription.js';
import { computeDues } from '../utils/dues.js';
import { logAudit } from '../services/auditService.js';
import { effectiveFeatures, isWorkspaceBlocked } from '../config/plans.js';
import { assertFeature } from '../middleware/requireFeature.js';

// Member session: auto-logout 10 minutes after PIN login (user decision).
const SESSION_SECONDS = 10 * 60;
const MAX_DEVICES = 2;
const DEFAULT_SLUG = 'team-iron-champs'; // main host only, when no slug is sent

function sha(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

function noStore(res) {
  res.setHeader('Cache-Control', 'no-store');
}

/** Strip internal fields from rows returned to members. */
function stripRow(row) {
  if (!row) return row;
  const obj = typeof row.toObject === 'function' ? row.toObject() : { ...row };
  delete obj.tenantId;
  delete obj.__v;
  return obj;
}

function safePdfUrl(url) {
  return typeof url === 'string' && /^https:\/\//i.test(url.trim()) ? url.trim() : '';
}

/**
 * Resolve the workspace for member login/setup. A provided slug must exist
 * (404 otherwise — never silently fall back to another tenant). With no
 * slug, default to the main-host workspace only.
 */
async function resolveTenant(slug) {
  if (slug !== undefined && slug !== null && slug !== '') {
    if (typeof slug !== 'string') throw new ApiError(400, 'Invalid workspace');
    const tenant = await Tenant.findOne({ slug: slug.toLowerCase().trim() });
    if (!tenant) throw new ApiError(404, 'Workspace not found');
    if (isWorkspaceBlocked(tenant)) {
      throw new ApiError(403, 'Workspace inactive. Please contact your gym.');
    }
    return tenant;
  }
  const tenant = await Tenant.findOne({ slug: DEFAULT_SLUG });
  if (!tenant) throw new ApiError(404, 'Workspace not found');
  if (isWorkspaceBlocked(tenant)) {
    throw new ApiError(403, 'Workspace inactive. Please contact your gym.');
  }
  return tenant;
}

function memberView(student, tenant) {
  const daysLeft = remainingDays(student.subscriptionEnd);
  const features = effectiveFeatures(tenant);
  // Diet is embedded in the member payload: withhold it when locked.
  const diet = !features.diet
    ? null
    : student.dietPlan
      ? { ...(student.dietPlan.toObject?.() || student.dietPlan) }
      : student.dietPlan;
  if (diet) diet.pdfUrl = safePdfUrl(diet.pdfUrl);
  return {
    id: student._id,
    name: student.name,
    memberId: student.barcode || String(student._id).slice(-6).toUpperCase(),
    phone: student.parentPhone,
    status: student.status,
    plan: student.plan,
    subscriptionStart: student.subscriptionStart,
    subscriptionEnd: student.subscriptionEnd,
    daysLeft,
    expired: daysLeft !== null && daysLeft < 0,
    monthlyFee: student.monthlyFee,
    shiftTiming: student.shiftTiming,
    gender: student.gender,
    bloodGroup: student.bloodGroup,
    classPlan: student.classPlan?.name || null,
    dietPlan: diet,
    features,
    rememberedDevices: (student.memberDevices || []).filter((d) => d.expiresAt > new Date()).length,
    workspace: {
      name: tenant.name,
      slug: tenant.slug,
      businessType: tenant.businessType,
      plan: tenant.plan || 'growth',
      planStatus: tenant.planStatus || 'active',
      features,
      contactPhone: tenant.branding?.contactPhone || '',
      contactEmail: tenant.branding?.contactEmail || '',
      address: tenant.branding?.address || '',
    },
  };
}

function signMemberToken(student, tenant, deviceId, expiresInSec) {
  return jwt.sign(
    {
      type: 'member',
      studentId: student._id,
      tenantId: tenant._id,
      sv: student.memberSessionVersion || 0,
      sid: String(deviceId),
    },
    env.memberJwtSecret,
    { expiresIn: expiresInSec }
  );
}

function setDeviceCookie(req, res, deviceToken, maxAgeSec) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `${MEMBER_COOKIE}=${deviceToken}; Path=/api/member; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`
  );
}

async function issueSession(req, res, student, tenant) {
  // Remembered device: random token in HttpOnly cookie, hash stored server-side.
  const deviceToken = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  student.memberDevices = (student.memberDevices || [])
    .filter((d) => d.expiresAt > now)
    .slice(-(MAX_DEVICES - 1));
  student.memberDevices.push({
    tokenHash: sha(deviceToken),
    createdAt: now,
    lastUsedAt: now,
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
    userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
  });
  const upd = await Student.updateOne(
    { _id: student._id, __v: student.__v },
    { $set: { memberDevices: student.memberDevices }, $inc: { __v: 1 } }
  );
  if (!upd.modifiedCount) throw new ApiError(409, 'Session conflict. Please login again.');
  const device = student.memberDevices[student.memberDevices.length - 1];
  const token = signMemberToken(student, tenant, device._id, SESSION_SECONDS);
  setDeviceCookie(req, res, deviceToken, SESSION_SECONDS);
  noStore(res);
  return {
    token,
    sessionExpiresAt: new Date(Date.now() + SESSION_SECONDS * 1000).toISOString(),
    member: memberView(student, tenant),
  };
}

function requireIdentifier(identifier) {
  if (typeof identifier !== 'string' || !identifier.trim()) {
    throw new ApiError(400, 'Enter your mobile number or member ID');
  }
  return identifier.trim();
}

function requirePinFormat(pin) {
  // Format is validated before any lookup/limiter accounting, so malformed
  // PINs neither leak account state nor burn the lockout budget.
  if (!validPinFormat(pin)) throw new ApiError(400, 'PIN must be 4 digits');
}

function requireNonTrivialPin(pin) {
  if (isTrivialPin(pin)) {
    throw new ApiError(400, 'That PIN is too easy to guess. Please choose a different 4-digit PIN.');
  }
}

// POST /api/member/login {identifier, pin, slug}
export const memberLogin = asyncHandler(async (req, res) => {
  const { identifier, pin, slug } = req.body || {};
  requirePinFormat(pin);
  const id = requireIdentifier(identifier);
  const tenant = await resolveTenant(slug);
  const { student } = await findMemberByIdentifier(tenant, id);
  const key = pinLimiterKey(tenant, student, id);
  pinLimiter.check(key);

  if (!student) {
    await dummyPinCompare(pin);
    pinLimiter.recordFail(key);
    throw new ApiError(401, 'Invalid mobile / member ID or PIN');
  }
  if (!student.memberPinHash) {
    // First-time setup UX: PIN_NOT_SET is only revealed after the account
    // rate-limit check above, and probing counts toward lockout. (Residual
    // existence oracle is the owner-accepted first-time-claim tradeoff.)
    await dummyPinCompare(pin);
    pinLimiter.recordFail(key);
    return res
      .status(409)
      .json({ code: 'PIN_NOT_SET', message: 'No PIN set yet. Create your PIN to continue.' });
  }
  if (!(await verifyMemberPin(student, pin))) {
    pinLimiter.recordFail(key);
    throw new ApiError(401, 'Invalid mobile / member ID or PIN');
  }
  pinLimiter.clear(key);
  res.json(await issueSession(req, res, student, tenant));
});

// POST /api/member/pin/setup {identifier, pin, slug} — first-time only, no PIN exists yet.
export const memberPinSetup = asyncHandler(async (req, res) => {
  const { identifier, pin, slug } = req.body || {};
  requirePinFormat(pin);
  requireNonTrivialPin(pin);
  const id = requireIdentifier(identifier);
  const tenant = await resolveTenant(slug);
  const { student } = await findMemberByIdentifier(tenant, id);
  const key = pinLimiterKey(tenant, student, id);
  pinLimiter.check(key);
  if (!student) {
    await dummyPinCompare(pin);
    pinLimiter.recordFail(key);
    throw new ApiError(401, 'Invalid mobile / member ID');
  }
  if (student.memberPinHash) {
    await dummyPinCompare(pin);
    pinLimiter.recordFail(key);
    throw new ApiError(409, 'PIN already set. Please login with your PIN.');
  }
  const hash = await bcrypt.hash(String(pin), 10);
  const claimed = await Student.findOneAndUpdate(
    { _id: student._id, $or: [{ memberPinHash: '' }, { memberPinHash: null }, { memberPinHash: { $exists: false } }] },
    { $set: { memberPinHash: hash, memberPinSetAt: new Date() } },
    { new: true }
  );
  if (!claimed) throw new ApiError(409, 'PIN already set. Please login with your PIN.');
  student.memberPinHash = hash; student.__v = claimed.__v;
  pinLimiter.clear(key);
  res.json(await issueSession(req, res, student, tenant));
});

// POST /api/member/session — exchange remembered-device cookie for a session.
export const memberRememberedSession = asyncHandler(async (req, res) => {
  const token = parseCookies(req)[MEMBER_COOKIE];
  if (!token) throw new ApiError(401, 'No remembered device');
  const student = await Student.findOne({ 'memberDevices.tokenHash': sha(token) });
  if (!student) throw new ApiError(401, 'Remembered device expired');
  const device = student.memberDevices.find((d) => d.tokenHash === sha(token));
  if (!device || device.expiresAt <= new Date()) throw new ApiError(401, 'Remembered device expired');
  const tenant = await Tenant.findById(student.tenantId);
  if (!tenant || isWorkspaceBlocked(tenant)) {
    throw new ApiError(403, 'Workspace inactive');
  }
  device.lastUsedAt = new Date();
  await student.save();
  const remainingSeconds = Math.max(1, Math.floor((new Date(device.expiresAt) - Date.now()) / 1000));
  const jwtToken = signMemberToken(student, tenant, device._id, Math.min(SESSION_SECONDS, remainingSeconds));
  noStore(res);
  res.json({
    token: jwtToken,
    sessionExpiresAt: new Date(device.expiresAt).toISOString(),
    member: memberView(student, tenant),
  });
});

// POST /api/member/logout — revoke this device (cookie and/or bearer JWT),
// which immediately revokes its outstanding member JWT via requireMember.
export const memberLogout = asyncHandler(async (req, res) => {
  const cookieToken = parseCookies(req)[MEMBER_COOKIE];
  if (cookieToken) {
    await Student.updateOne(
      { 'memberDevices.tokenHash': sha(cookieToken) },
      { $pull: { memberDevices: { tokenHash: sha(cookieToken) } } }
    );
  }
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(auth.split(' ')[1], env.memberJwtSecret, { algorithms: ['HS256'] });
      if (decoded.type === 'member' && decoded.studentId && decoded.sid) {
        const student = await Student.findById(decoded.studentId);
        if (student) {
          student.memberDevices = (student.memberDevices || []).filter(
            (d) => String(d._id) !== String(decoded.sid)
          );
          await student.save();
        }
      }
    } catch {
      /* already-invalid token: logout still succeeds */
    }
  }
  setDeviceCookie(req, res, '', 0);
  noStore(res);
  res.json({ ok: true });
});

function monthLabel(key) {
  const [y, m] = String(key).split('-').map(Number);
  if (!y || !m) return key;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export const memberMe = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.member._id).populate('classPlan', 'name');
  const today = todayString();
  const monthPrefix = today.slice(0, 7);
  const [todayAttendance, visitDays, payments] = await Promise.all([
    Attendance.findOne({ tenantId: req.tenantId, studentId: student._id, date: today }).lean(),
    Attendance.distinct('date', {
      tenantId: req.tenantId,
      studentId: student._id,
      date: { $regex: `^${monthPrefix}` },
      status: { $in: ['present', 'late', 'half_day'] },
    }),
    Payment.find({ tenantId: req.tenantId, student: student._id }).lean(),
  ]);
  const totalPaid = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const dues = computeDues(student, payments);
  res.json({
    member: memberView(student, req.tenant),
    summary: {
      todayAttendance: stripRow(todayAttendance),
      monthVisits: visitDays.length, // distinct IST days, not rows
      totalPaid,
      totalPaidLabel: 'Total paid since joining',
      amountDue: dues.amountDue,
      dueLabel: dues.dueLabel,
      duesStatus: dues.status,
      duesStatusLabel: dues.statusLabel,
      duesMessage: dues.message,
      lastFee: dues.lastFee,
      lastFeeLabel: dues.lastFeeLabel,
      nextDue: dues.nextDue,
      nextDueLabel: dues.nextDueLabel,
      paidThisMonth: dues.paidThisMonth,
      periodFee: dues.periodFee,
      dueForMonth: dues.forMonth,
      extendedWithoutFee: Boolean(dues.extendedWithoutFee),
      extendedWithoutFee: Boolean(dues.extendedWithoutFee),
    },
  });
});

// POST /api/member/checkin {deskToken} — logged-in member checks self in/out.
// Identity comes from the member token only; expired/paused members are
// denied. Attendance is marked ONLY with a valid rotating desk-QR token
// scanned at the gym — there is no button-only check-in.
export const memberCheckIn = asyncHandler(async (req, res) => {
  const { deskToken, lat, lng, accuracy } = req.body || {};
  const hasDeskToken = deskToken !== undefined && deskToken !== null && deskToken !== '';
  if (!hasDeskToken) {
    throw new ApiError(400, 'Scan the QR code at the gym to mark attendance.');
  }
  if (String(deskToken).trim().startsWith('FEASY-GYM:')) {
    // Printed static QR: presence proven by GPS instead of rotation.
    // (qrAttendance itself is gated at the route.)
    assertFeature(req.tenant, 'gpsCheckin');
    if (!verifyGymToken(deskToken, req.tenant.slug)) {
      throw new ApiError(400, 'This QR belongs to a different gym. Scan the QR poster at your gym.');
    }
    const loc = req.tenant.branding?.location;
    if (!loc || loc.lat === null || loc.lat === undefined || loc.lng === null || loc.lng === undefined) {
      throw new ApiError(409, 'Gym location not set by admin yet. Please ask reception to set it in the admin app.');
    }
    const mLat = Number(lat);
    const mLng = Number(lng);
    if (!Number.isFinite(mLat) || !Number.isFinite(mLng) || Math.abs(mLat) > 90 || Math.abs(mLng) > 180) {
      throw new ApiError(400, 'Location is required for gym QR check-in. Allow location access and scan again.');
    }
    const radiusM = Number(loc.radiusM) > 0 ? Number(loc.radiusM) : 150;
    const acc = Number.isFinite(Number(accuracy)) ? Math.min(Math.max(Number(accuracy), 0), 100) : 0;
    const dist = haversineMeters(mLat, mLng, Number(loc.lat), Number(loc.lng));
    if (dist > radiusM + acc) {
      const distText = dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
      throw new ApiError(403, `You appear to be ${distText} from the gym. Check-in works only at the gym — scan the poster when you arrive.`);
    }
  } else if (!verifyDeskToken(deskToken, req.tenant.slug)) {
    throw new ApiError(400, 'Invalid or expired desk QR code. Please scan the current code at reception.');
  }
  const student = req.member;
  const { action, attendance, checkedAt } = await toggleCheckIn({
    tenantId: req.tenantId, studentId: student._id, method: 'qr', gateStudent: student,
  });
  const messages = {
    in: 'Checked in. Have a great workout!',
    out: `Checked out after ${attendance.durationMinutes || 0} min. See you soon!`,
    already: 'You are already checked in!',
  };
  const actions = { in: 'checked_in', out: 'checked_out', already: 'already_checked_in' };
  res.json({
    action: actions[action],
    message: messages[action],
    checkedAt,
    attendance: stripRow(attendance),
  });
});

// POST /api/member/pin/change {currentPin, newPin} — verify current, revoke other devices.
export const memberChangePin = asyncHandler(async (req, res) => {
  const { currentPin, newPin } = req.body || {};
  requirePinFormat(currentPin);
  requirePinFormat(newPin);
  requireNonTrivialPin(newPin);
  if (currentPin === newPin) throw new ApiError(400, 'New PIN must be different from your current PIN');
  const key = pinLimiterKey(req.tenant, req.member, '');
  pinLimiter.check(key);
  const student = await Student.findById(req.member._id).select('+memberPinHash');
  if (!(await verifyMemberPin(student, currentPin))) {
    pinLimiter.recordFail(key);
    throw new ApiError(401, 'Current PIN is incorrect');
  }
  student.memberPinHash = await bcrypt.hash(String(newPin), 10);
  student.memberPinSetAt = new Date();
  // Keep only this device; removing the others revokes their JWTs at once.
  const currentDeviceId = String(req.memberDevice?._id || '');
  student.memberDevices = (student.memberDevices || []).filter(
    (d) => String(d._id) === currentDeviceId
  );
  await student.save();
  pinLimiter.clear(key);
  const body = { ok: true, message: 'PIN changed. Other phones were signed out.' };
  if (student.memberDevices.length === 1) {
    const device = student.memberDevices[0];
    const remaining = Math.max(1, Math.floor((new Date(device.expiresAt) - Date.now()) / 1000));
    body.token = signMemberToken(student, req.tenant, device._id, Math.min(SESSION_SECONDS, remaining));
    body.sessionExpiresAt = new Date(device.expiresAt).toISOString();
  }
  res.json(body);
});

// GET /api/member/support — gym contact from tenant branding; notices are
// derived from real subscription state (never fabricated).
export const memberSupport = asyncHandler(async (req, res) => {
  const student = req.member;
  const notices = [];
  const daysLeft = remainingDays(student.subscriptionEnd);
  if (student.status === 'paused') {
    notices.push({
      id: 'paused',
      title: 'Membership paused',
      message: 'Your membership is currently paused. Please contact reception to resume.',
      date: todayString(),
    });
  } else if (daysLeft !== null && daysLeft < 0) {
    notices.push({
      id: 'renewal',
      title: 'Membership expired',
      message: 'Your membership has expired. Please renew at reception to continue.',
      date: todayString(),
    });
  } else if (daysLeft !== null && daysLeft <= 7) {
    notices.push({
      id: 'renewal',
      title: 'Renewal due soon',
      message:
        daysLeft === 0
          ? 'Your membership expires today. Please renew at reception.'
          : `Your membership expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}. Please renew at reception.`,
      date: todayString(),
    });
  }
  res.json({
    workspace: {
      name: req.tenant.name,
      slug: req.tenant.slug,
      features: effectiveFeatures(req.tenant),
      contactPhone: req.tenant.branding?.contactPhone || '',
      contactEmail: req.tenant.branding?.contactEmail || '',
      address: req.tenant.branding?.address || '',
    },
    notices,
  });
});

export const memberAttendance = asyncHandler(async (req, res) => {
  const rows = await Attendance.find({ tenantId: req.tenantId, studentId: req.member._id })
    .sort({ date: -1 })
    .limit(60)
    .lean();
  res.json({ attendance: rows.map(stripRow) });
});

export const memberPayments = asyncHandler(async (req, res) => {
  const rows = await Payment.find({ tenantId: req.tenantId, student: req.member._id })
    .sort({ paidAt: -1 })
    .limit(60)
    .lean();
  res.json({
    payments: rows.map((p) => ({
      ...stripRow(p),
      forMonthLabel: /^\d{4}-\d{2}$/.test(p.forMonth || '') ? monthLabel(p.forMonth) : null,
    })),
  });
});

// PUT /api/students/:id/member-pin (staff owner/admin) {pin} — set/reset,
// revokes all member devices + outstanding JWTs.
export const staffSetMemberPin = asyncHandler(async (req, res) => {
  const { pin } = req.body || {};
  requirePinFormat(pin);
  requireNonTrivialPin(pin);
  const student = await Student.findOne({ _id: req.params.id, tenantId: req.tenantId }).select('+memberPinHash');
  if (!student) throw new ApiError(404, 'Member not found');
  student.memberPinHash = await bcrypt.hash(String(pin), 10);
  student.memberPinSetAt = new Date();
  student.memberDevices = [];
  student.memberSessionVersion = (student.memberSessionVersion || 0) + 1;
  await student.save();
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'member.pin.reset', entityType: 'Member',
    entityId: student._id,
    description: `Set/reset member PIN for ${student.name} (remembered phones signed out)`,
    ip: req.ip,
  });
  res.json({ ok: true, message: 'Member PIN set. Member can now login with mobile / member ID + PIN.' });
});
