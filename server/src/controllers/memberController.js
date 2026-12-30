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

// Member session: auto-logout 10 minutes after PIN login (user decision).
const SESSION_SECONDS = 10 * 60;
const MAX_DEVICES = 2;
// In-memory PIN attempt limiter: key -> {fails, lockedUntil}
const attempts = new Map();

function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function digits(s) { return String(s || '').replace(/\D/g, ''); }
function sha(s) { return crypto.createHash('sha256').update(s).digest('hex'); }

function checkRate(key) {
  const a = attempts.get(key);
  if (a && a.lockedUntil > Date.now()) {
    throw new ApiError(429, 'Too many attempts. Please try again in a few minutes.');
  }
}
function recordFail(key) {
  const a = attempts.get(key) || { fails: 0, lockedUntil: 0 };
  a.fails += 1;
  if (a.fails >= 5) { a.lockedUntil = Date.now() + 15 * 60 * 1000; a.fails = 0; }
  attempts.set(key, a);
}

async function resolveTenant(slug) {
  const wanted = String(slug || 'team-iron-champs').toLowerCase().trim();
  return (await Tenant.findOne({ slug: wanted, status: 'active' }))
    || (await Tenant.findOne({ slug: 'feasy-main', status: 'active' }));
}

async function findMember(tenant, identifier) {
  const id = String(identifier || '').trim();
  if (!id || !tenant) return null;
  const d = digits(id);
  const or = [{ barcode: new RegExp(`^${esc(id)}$`, 'i') }];
  if (d.length >= 10) or.push({ parentPhone: new RegExp(`${esc(d.slice(-10))}$`) });
  if (/^[a-f0-9]{4,24}$/i.test(id)) {
    or.push({ $expr: { $regexMatch: { input: { $toString: '$_id' }, regex: `${esc(id)}$`, options: 'i' } } });
  }
  return Student.findOne({ tenantId: tenant._id, $or: or }).select('+memberPinHash');
}

function memberView(student, tenant) {
  const end = student.subscriptionEnd ? new Date(student.subscriptionEnd) : null;
  const daysLeft = end ? Math.ceil((end - Date.now()) / 86400000) : null;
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
    dietPlan: student.dietPlan,
    rememberedDevices: (student.memberDevices || []).filter((d) => d.expiresAt > new Date()).length,
    workspace: {
      name: tenant.name,
      slug: tenant.slug,
      businessType: tenant.businessType,
      contactPhone: tenant.branding?.contactPhone || '',
      address: tenant.branding?.address || '',
    },
  };
}

function todayString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function issueSession(req, res, student, tenant) {
  const token = jwt.sign(
    { type: 'member', studentId: student._id, tenantId: tenant._id },
    env.jwtSecret,
    { expiresIn: SESSION_SECONDS }
  );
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
  await student.save();
  const secure = req.headers['x-forwarded-proto'] === 'https' || req.secure;
  res.setHeader('Set-Cookie',
    `${MEMBER_COOKIE}=${deviceToken}; Path=/api/member; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${secure ? '; Secure' : ''}`);
  return { token, sessionExpiresAt: new Date(Date.now() + SESSION_SECONDS * 1000).toISOString(), member: memberView(student, tenant) };
}

function validPin(pin) { return /^\d{4}$/.test(String(pin || '')); }

// POST /api/member/login {identifier, pin, slug}
export const memberLogin = asyncHandler(async (req, res) => {
  const { identifier, pin, slug } = req.body || {};
  const key = `${req.ip}:${String(identifier || '').toLowerCase()}`;
  checkRate(key);
  const tenant = await resolveTenant(slug);
  const student = await findMember(tenant, identifier);
  if (!student || !student.memberPinHash) {
    recordFail(key);
    if (student && !student.memberPinHash) {
      // Lets UI offer first-time PIN setup (dev MVP; see report risk note).
      return res.status(409).json({ code: 'PIN_NOT_SET', message: 'No PIN set yet. Create your PIN to continue.' });
    }
    throw new ApiError(401, 'Invalid mobile / member ID or PIN');
  }
  if (!validPin(pin)) { recordFail(key); throw new ApiError(400, 'PIN must be 4 digits'); }
  if (!(await bcrypt.compare(String(pin || ''), student.memberPinHash))) {
    recordFail(key);
    throw new ApiError(401, 'Invalid mobile / member ID or PIN');
  }
  attempts.delete(key);
  res.json(await issueSession(req, res, student, tenant));
});

// POST /api/member/pin/setup {identifier, pin, slug} — first-time only, no PIN exists yet.
export const memberPinSetup = asyncHandler(async (req, res) => {
  const { identifier, pin, slug } = req.body || {};
  if (!validPin(pin)) throw new ApiError(400, 'PIN must be 4 digits');
  const key = `${req.ip}:setup:${String(identifier || '').toLowerCase()}`;
  checkRate(key);
  const tenant = await resolveTenant(slug);
  const student = await findMember(tenant, identifier);
  if (!student) { recordFail(key); throw new ApiError(401, 'Invalid mobile / member ID'); }
  if (student.memberPinHash) throw new ApiError(409, 'PIN already set. Please login with your PIN.');
  student.memberPinHash = await bcrypt.hash(String(pin), 10);
  student.memberPinSetAt = new Date();
  await student.save();
  attempts.delete(key);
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
  device.lastUsedAt = new Date();
  const tenant = await Tenant.findById(student.tenantId);
  if (!tenant || tenant.status !== 'active') throw new ApiError(403, 'Workspace inactive');
  const remainingSeconds = Math.max(1, Math.floor((new Date(device.expiresAt) - Date.now()) / 1000));
  const jwtToken = jwt.sign(
    { type: 'member', studentId: student._id, tenantId: tenant._id },
    env.jwtSecret, { expiresIn: Math.min(SESSION_SECONDS, remainingSeconds) }
  );
  await student.save();
  res.json({ token: jwtToken, sessionExpiresAt: new Date(device.expiresAt).toISOString(), member: memberView(student, tenant) });
});

// POST /api/member/logout — revoke this device.
export const memberLogout = asyncHandler(async (req, res) => {
  const token = parseCookies(req)[MEMBER_COOKIE];
  if (token) {
    await Student.updateOne(
      { 'memberDevices.tokenHash': sha(token) },
      { $pull: { memberDevices: { tokenHash: sha(token) } } }
    );
  }
  res.setHeader('Set-Cookie', `${MEMBER_COOKIE}=; Path=/api/member; HttpOnly; SameSite=Lax; Max-Age=0`);
  res.json({ ok: true });
});

export const memberMe = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.member._id).populate('classPlan', 'name');
  const today = todayString();
  const monthPrefix = today.slice(0, 7);
  const [todayAttendance, monthVisits, payments] = await Promise.all([
    Attendance.findOne({ tenantId: req.tenantId, studentId: student._id, date: today })
      .sort({ createdAt: -1 }).lean(),
    Attendance.countDocuments({
      tenantId: req.tenantId, studentId: student._id,
      date: { $regex: `^${monthPrefix}` }, status: { $in: ['present', 'late', 'half_day'] },
    }),
    Payment.find({ tenantId: req.tenantId, student: student._id }).lean(),
  ]);
  const totalPaid = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
  // Simple dues signal: monthly-plan members with no payment recorded for the
  // current month owe their monthly fee. Other plans: no computed due.
  const paidThisMonth = payments.some((p) => p.forMonth === monthPrefix);
  const amountDue = student.plan === 'monthly' && !paidThisMonth ? (student.monthlyFee || 0) : 0;
  res.json({
    member: memberView(student, req.tenant),
    summary: { todayAttendance, monthVisits, totalPaid, amountDue },
  });
});

// POST /api/member/checkin — logged-in member checks self in/out.
// Identity comes from the member token only; expired/paused members are denied.
export const memberCheckIn = asyncHandler(async (req, res) => {
  const student = req.member;
  const view = memberView(student, req.tenant);
  if (student.status !== 'active') {
    throw new ApiError(403, `Membership is ${student.status}. Please see reception.`);
  }
  if (view.expired) {
    throw new ApiError(403, 'Membership expired. Please renew at reception to check in.');
  }
  const today = todayString();
  let attendance = await Attendance.findOne({
    tenantId: req.tenantId, studentId: student._id, date: today,
  }).sort({ createdAt: -1 });

  if (!attendance || attendance.checkOut) {
    attendance = await Attendance.create({
      tenantId: req.tenantId, studentId: student._id, date: today,
      checkIn: new Date(), method: 'qr', status: 'present',
    });
    return res.json({ action: 'checked_in', message: 'Checked in. Have a great workout!', attendance });
  }
  const diffMinutes = Math.max(0, Math.round((Date.now() - new Date(attendance.checkIn).getTime()) / 60000));
  if (diffMinutes < 1) {
    return res.json({ action: 'already_checked_in', message: 'You are already checked in!', attendance });
  }
  attendance.checkOut = new Date();
  attendance.durationMinutes = diffMinutes;
  await attendance.save();
  res.json({ action: 'checked_out', message: `Checked out after ${diffMinutes} min. See you soon!`, attendance });
});

// POST /api/member/pin/change {currentPin, newPin} — verify current, revoke other devices.
export const memberChangePin = asyncHandler(async (req, res) => {
  const { currentPin, newPin } = req.body || {};
  if (!validPin(currentPin) || !validPin(newPin)) throw new ApiError(400, 'PIN must be 4 digits');
  const key = `${req.ip}:change:${req.member._id}`;
  checkRate(key);
  const student = await Student.findById(req.member._id).select('+memberPinHash');
  if (!student.memberPinHash || !(await bcrypt.compare(String(currentPin || ''), student.memberPinHash))) {
    recordFail(key);
    throw new ApiError(401, 'Current PIN is incorrect');
  }
  student.memberPinHash = await bcrypt.hash(String(newPin), 10);
  student.memberPinSetAt = new Date();
  const cookieToken = parseCookies(req)[MEMBER_COOKIE];
  student.memberDevices = cookieToken
    ? (student.memberDevices || []).filter((d) => d.tokenHash === sha(cookieToken))
    : [];
  await student.save();
  attempts.delete(key);
  res.json({ ok: true, message: 'PIN changed. Other phones were signed out.' });
});

// GET /api/member/support — gym contact from tenant branding; notices when available.
export const memberSupport = asyncHandler(async (req, res) => {
  res.json({
    workspace: {
      name: req.tenant.name,
      slug: req.tenant.slug,
      contactPhone: req.tenant.branding?.contactPhone || '',
      address: req.tenant.branding?.address || '',
    },
    notices: [],
  });
});

export const memberAttendance = asyncHandler(async (req, res) => {
  const rows = await Attendance.find({ tenantId: req.tenantId, studentId: req.member._id })
    .sort({ date: -1 }).limit(60).lean();
  res.json({ attendance: rows });
});

export const memberPayments = asyncHandler(async (req, res) => {
  const rows = await Payment.find({ tenantId: req.tenantId, student: req.member._id })
    .sort({ paidAt: -1 }).limit(60).lean();
  res.json({ payments: rows });
});

// PUT /api/students/:id/member-pin (staff) {pin} — set/reset, revokes devices.
export const staffSetMemberPin = asyncHandler(async (req, res) => {
  const { pin } = req.body || {};
  if (!validPin(pin)) throw new ApiError(400, 'PIN must be 4 digits');
  const student = await Student.findOne({ _id: req.params.id, tenantId: req.tenantId }).select('+memberPinHash');
  if (!student) throw new ApiError(404, 'Member not found');
  student.memberPinHash = await bcrypt.hash(String(pin), 10);
  student.memberPinSetAt = new Date();
  student.memberDevices = [];
  await student.save();
  res.json({ ok: true, message: 'Member PIN set. Member can now login with mobile / member ID + PIN.' });
});
