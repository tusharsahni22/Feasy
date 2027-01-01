import Student from '../models/Student.js';
import ClassPlan from '../models/ClassPlan.js';
import Subject from '../models/Subject.js';
import Payment from '../models/Payment.js';
import ReminderLog from '../models/ReminderLog.js';
import Attendance from '../models/Attendance.js';
import Notice from '../models/Notice.js';
import AuditLog from '../models/AuditLog.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { computeFees } from '../utils/fees.js';
import { computeEndDate } from '../utils/subscription.js';
import { decorateStudent } from '../utils/decorate.js';
import { getSettings } from '../services/settingsService.js';
import { logAudit } from '../services/auditService.js';
import { esc } from '../utils/memberSecurity.js';
import { PLAN_MONTHS, PLAN_LABELS } from '../utils/subscription.js';
import { computeDues, groupPaymentsByStudent, duesPaymentWindow } from '../utils/dues.js';
import { businessDateString, monthKey, addMonthsToKey, addDaysToDateString, todayString } from '../utils/dates.js';
import { clampLimit, clampOffset, requireValidDate } from '../utils/validate.js';
import { effectiveLimits, getPlan, hasFeature } from '../config/plans.js';

const STUDENT_STATUSES = ['active', 'inactive', 'paused'];
const GENDERS = ['male', 'female', 'other'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];

function validateStudentEnums(body) {
  if (body.status !== undefined && !STUDENT_STATUSES.includes(body.status)) {
    throw new ApiError(400, `status must be one of: ${STUDENT_STATUSES.join(', ')}`);
  }
  if (body.gender !== undefined && body.gender !== '' && !GENDERS.includes(body.gender)) {
    throw new ApiError(400, `gender must be one of: ${GENDERS.join(', ')}`);
  }
  if (body.bloodGroup !== undefined && body.bloodGroup !== '' && !BLOOD_GROUPS.includes(body.bloodGroup)) {
    throw new ApiError(400, 'Invalid blood group');
  }
  if (body.plan !== undefined && !PLAN_MONTHS[body.plan]) {
    throw new ApiError(400, `plan must be one of: ${Object.keys(PLAN_MONTHS).join(', ')}`);
  }
  for (const field of ['notes', 'shiftTiming']) {
    if (body[field] !== undefined && body[field] !== null &&
        (typeof body[field] !== 'string' || body[field].length > 1000)) {
      throw new ApiError(400, `${field} must be text of 1000 characters or less`);
    }
  }
}

/**
 * Validate and clean a 10-digit Indian mobile number.
 * Strips leading 0 or +91/91. Must be exactly 10 digits starting with 6-9.
 */
function cleanAndValidatePhone(rawPhone, fieldLabel = 'Contact number') {
  if (!rawPhone || typeof rawPhone !== 'string') {
    throw new ApiError(400, `${fieldLabel} is required`);
  }
  let digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(digits)) {
    throw new ApiError(400, `${fieldLabel} must be a valid 10-digit mobile number`);
  }
  return digits;
}

/** Resolve class + subjects, then compute the fee snapshot and subscription window. */
async function buildFeeAndSubscription(body, existing = null, tenantId = null) {
  const classId = body.classPlan ?? existing?.classPlan;
  const cls = await ClassPlan.findOne(tenantId ? { _id: classId, tenantId } : { _id: classId });
  if (!cls) throw new ApiError(400, 'A valid class is required');

  const subjectIds = body.subjects ?? existing?.subjects?.map(String) ?? [];
  const subjects = subjectIds.length
    ? await Subject.find(tenantId ? { _id: { $in: subjectIds }, tenantId } : { _id: { $in: subjectIds } })
    : [];
  if (subjectIds.length && subjects.length !== subjectIds.length) {
    throw new ApiError(400, 'One or more selected subjects are invalid');
  }

  const fees = computeFees(cls.baseMonthlyFee, subjects);
  const plan = body.plan ?? existing?.plan ?? 'monthly';
  if (!PLAN_MONTHS[plan]) throw new ApiError(400, 'Invalid plan');
  const start = body.subscriptionStart
    ? requireValidDate(body.subscriptionStart, 'subscription start date')
    : existing?.subscriptionStart ?? new Date();

  let end;
  if (body.subscriptionEnd) end = requireValidDate(body.subscriptionEnd, 'subscription end date');
  else if (body.plan || body.subscriptionStart || !existing) end = computeEndDate(start, plan);
  else end = existing.subscriptionEnd;
  if (new Date(end) < new Date(start)) {
    throw new ApiError(400, 'Subscription end date cannot be before the start date');
  }

  return { fees, plan, start, end, subjectIds };
}


const escRe = esc;

/**
 * Reject duplicate mobile / member ID within the tenant. (Existing legacy
 * duplicates are left untouched; an update that keeps the member's own
 * values is allowed, changing to another member's value is not.)
 */
async function assertNoDuplicateIdentity(tenantId, phone, barcode, excludeId = null) {
  const notSelf = excludeId ? { _id: { $ne: excludeId } } : {};
  const phoneVariants = [phone, `+91${phone}`, `91${phone}`, `0${phone}`];
  const phoneClash = await Student.findOne({
    tenantId,
    parentPhone: { $in: phoneVariants },
    ...notSelf,
  }).select('_id');
  // Only block when this would create a *new* duplicate: if the member
  // already shares the number (legacy siblings), keeping it is fine.
  if (phoneClash) {
    const self = excludeId
      ? await Student.findOne({ _id: excludeId, tenantId }).select('parentPhone')
      : null;
    const selfDigits = self ? String(self.parentPhone).replace(/\D/g, '').slice(-10) : null;
    if (selfDigits !== phone) {
      throw new ApiError(409, 'Another member already uses this mobile number');
    }
  }
  if (barcode) {
    const barcodeClash = await Student.findOne({
      tenantId,
      barcode: new RegExp(`^${escRe(barcode)}$`, 'i'),
      ...notSelf,
    }).select('_id');
    if (barcodeClash) {
      throw new ApiError(409, 'Another member already uses this member ID / barcode');
    }
  }
}

// GET /api/students
export const listStudents = asyncHandler(async (req, res) => {
  const { q, classPlan, status, sort } = req.query;
  if (status && !STUDENT_STATUSES.includes(status)) {
    throw new ApiError(400, `status must be one of: ${STUDENT_STATUSES.join(', ')}`);
  }
  // Tenant's own lead-days (was global settings — wrong for other tenants).
  const { reminderLeadDays } = await getSettings(req.tenantId);
  const limit = clampLimit(req.query.limit, 2000, 2000);
  const offset = clampOffset(req.query.offset);

  if (q !== undefined && typeof q !== 'string') throw new ApiError(400, 'Invalid search');
  if (classPlan !== undefined && typeof classPlan !== 'string') throw new ApiError(400, 'Invalid class filter');
  const filter = { tenantId: req.tenantId };
  if (classPlan) filter.classPlan = classPlan;
  if (status) filter.status = status;
  if (q) {
    const term = q.trim();
    const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    // Case-insensitive search by name, contact, phone, member ID (barcode),
    // and full/partial Mongo ID (e.g. the last 6 chars shown in attendance).
    filter.$or = [
      { name: rx },
      { parentName: rx },
      { parentPhone: rx },
      { barcode: rx },
      { $expr: { $regexMatch: { input: { $toString: '$_id' }, regex: rx } } },
    ];
  }

  const students = await Student.find(filter)
    .populate('classPlan')
    .populate('subjects')
    .lean();

  // Server-side billing-coverage dues (bounded payment window), so the
  // client never recomputes dues from a truncated payments page.
  const payments = students.length
    ? await Payment.find({ tenantId: req.tenantId, ...duesPaymentWindow() })
        .select('student amount forMonth paidAt createdAt tag customTag method')
        .lean()
    : [];
  const paymentsByStudent = groupPaymentsByStudent(payments);

  let decorated = students.map((s) =>
    decorateStudent(s, reminderLeadDays, {
      role: req.user?.role,
      isSuperAdmin: req.user?.isSuperAdmin,
      dues: computeDues(s, paymentsByStudent.get(String(s._id)) || []),
    })
  );

  if (sort === 'remaining') {
    decorated.sort((a, b) => (a.remainingDays ?? 1e9) - (b.remainingDays ?? 1e9));
  } else if (sort === 'name') {
    decorated.sort((a, b) => a.name.localeCompare(b.name));
  } else {
    decorated.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  res.setHeader('X-Total-Count', String(decorated.length));
  res.json(decorated.slice(offset, offset + limit));
});

// GET /api/students/:id
export const getStudent = asyncHandler(async (req, res) => {
  const { reminderLeadDays } = await getSettings(req.tenantId);
  const student = await Student.findOne({ _id: req.params.id, tenantId: req.tenantId })
    .populate('classPlan')
    .populate('subjects')
    .lean();
  if (!student) throw new ApiError(404, 'Member not found in your workspace');
  const payments = await Payment.find({
    tenantId: req.tenantId, student: student._id, ...duesPaymentWindow(),
  }).select('student amount forMonth paidAt createdAt tag customTag method').lean();
  res.json(decorateStudent(student, reminderLeadDays, {
    role: req.user?.role,
    isSuperAdmin: req.user?.isSuperAdmin,
    dues: computeDues(student, payments),
  }));
});

// GET /api/students/:id/history — full member profile aggregation:
// payments (totals, method split, last-6-month bars, timeline),
// attendance (visits, streak, avg duration, weekly bars, heat days),
// membership events (join + renewals), diet plan, active notices.
// Tenant-scoped, staff auth (route). Real data only; empty arrays when
// nothing recorded yet.
export const getStudentHistory = asyncHandler(async (req, res) => {
  const { reminderLeadDays } = await getSettings(req.tenantId);
  const student = await Student.findOne({ _id: req.params.id, tenantId: req.tenantId })
    .populate('classPlan')
    .populate('subjects')
    .lean();
  if (!student) throw new ApiError(404, 'Member not found in your workspace');

  const [payments, attendance, notices, audit] = await Promise.all([
    Payment.find({ tenantId: req.tenantId, student: student._id })
      .sort({ paidAt: -1 }).limit(1000).lean(),
    Attendance.find({ tenantId: req.tenantId, studentId: student._id })
      .sort({ date: -1 }).limit(1000).lean(),
    (req.user?.isSuperAdmin || hasFeature(req.tenant, 'notices'))
      ? Notice.find({ tenantId: req.tenantId, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).limit(20).lean()
      : Promise.resolve([]),
    (req.user?.isSuperAdmin || hasFeature(req.tenant, 'audit'))
      ? AuditLog.find({ tenantId: req.tenantId, $or: [{ entityId: String(student._id) }, { 'changes.studentId': String(student._id) }] }).sort({ createdAt: -1 }).limit(100).lean()
      : Promise.resolve([]),
  ]);

  const duesPayments = payments.filter((pay) => {
    const w = duesPaymentWindow();
    return !w.paidAt || new Date(pay.paidAt) >= w.paidAt.$gte;
  });
  const dues = computeDues(student, duesPayments.length ? duesPayments : payments);
  const decorated = decorateStudent(student, reminderLeadDays, {
    role: req.user?.role,
    isSuperAdmin: req.user?.isSuperAdmin,
    dues,
  });

  // --- Payments aggregation (IST months) ---
  const [paidAgg] = await Payment.aggregate([{ $match: { tenantId: req.tenantId, student: student._id } }, { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }]);
  const totalPaid = paidAgg?.total || 0;
  const methodMap = new Map();
  for (const pay of payments) {
    if (!pay.method) continue; // extension without fee: no money moved
    const m = String(pay.method).toLowerCase();
    const row = methodMap.get(m) || { method: m, total: 0, count: 0 };
    row.total += Number(pay.amount) || 0;
    row.count += 1;
    methodMap.set(m, row);
  }
  const TAG_LABELS = {
    on_time: 'On time', late_fee: 'Late fee', extension: 'Extension',
    extension_without_fee: 'Extension without fee', admission: 'Admission', other: 'Other',
  };
  const tagMap = new Map();
  for (const pay of payments) {
    const key = pay.tag || 'untagged';
    const row = tagMap.get(key) || {
      tag: key, label: TAG_LABELS[key] || 'Untagged', total: 0, count: 0,
    };
    row.total += Number(pay.amount) || 0;
    row.count += 1;
    tagMap.set(key, row);
  }
  const curKey = monthKey(new Date());
  const monthly = [];
  for (let i = 5; i >= 0; i -= 1) {
    const key = addMonthsToKey(curKey, -i);
    const rows = payments.filter((pay) => monthKey(pay.paidAt || pay.createdAt) === key);
    monthly.push({
      key,
      label: new Date(`${key}-01T12:00:00Z`).toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' }),
      total: rows.reduce((sum, pay) => sum + (Number(pay.amount) || 0), 0),
      count: rows.length,
    });
  }

  // --- Attendance aggregation ---
  const visits = attendance.filter((a) => a.status !== 'absent');
  const durations = visits.map((a) => Number(a.durationMinutes) || 0).filter((d) => d > 0);
  const visitDates = new Set(visits.map((a) => a.date));
  let streak = 0;
  let cursor = todayString();
  if (!visitDates.has(cursor)) cursor = addDaysToDateString(cursor, -1);
  while (visitDates.has(cursor)) {
    streak += 1;
    cursor = addDaysToDateString(cursor, -1);
  }
  // Visits per week, last 8 weeks (Monday-start, IST dates).
  const weekly = [];
  const today = todayString();
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 Sun
  const thisMonday = addDaysToDateString(today, -((dow + 6) % 7));
  for (let i = 7; i >= 0; i -= 1) {
    const start = addDaysToDateString(thisMonday, -7 * i);
    const end = addDaysToDateString(start, 6);
    weekly.push({
      weekStart: start,
      label: new Date(`${start}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
      count: visits.filter((a) => a.date >= start && a.date <= end).length,
    });
  }

  // --- Membership events: join, renewal payments, audited changes ---
  const events = [];
  events.push({
    type: 'joined',
    date: student.subscriptionStart || student.createdAt,
    label: 'Membership started',
    detail: `${PLAN_LABELS[student.plan] || student.plan || ''} plan`.trim(),
  });
  for (const pay of [...payments].reverse()) {
    if (pay.renewed) {
      events.push({
        type: 'renewal',
        date: pay.paidAt || pay.createdAt,
        label: 'Renewed / extended',
        detail: [
          pay.tag === 'extension_without_fee' && !(Number(pay.amount) > 0)
            ? 'Extension without fee ₹0'
            : `₹${Number(pay.amount) || 0} via ${String(pay.method || '').toUpperCase()}`,
          pay.forMonth ? `fee for ${pay.forMonth}` : '',
          pay.tag === 'other' && pay.customTag ? pay.customTag : (TAG_LABELS[pay.tag] || ''),
        ].filter(Boolean).join(' · '),
      });
    }
  }
  for (const log of audit) {
    if (log.action === 'member.update' && log.changes?.after) {
      const b = log.changes.before || {};
      const a = log.changes.after || {};
      const bits = [];
      if (a.plan && b.plan && a.plan !== b.plan) bits.push(`Plan ${b.plan} → ${a.plan}`);
      if (a.subscriptionEnd && b.subscriptionEnd && a.subscriptionEnd !== b.subscriptionEnd) {
        bits.push(`Expiry ${businessDateString(b.subscriptionEnd)} → ${businessDateString(a.subscriptionEnd)}`);
      }
      if (a.status && b.status && a.status !== b.status) bits.push(`Status ${b.status} → ${a.status}`);
      if (bits.length) {
        events.push({ type: 'change', date: log.createdAt, label: 'Membership updated', detail: bits.join(' · ') });
      }
    }
  }
  events.sort((x, y) => new Date(y.date) - new Date(x.date));

  res.json({
    student: decorated,
    dues,
    payments: {
      totalPaid,
      count: payments.length,
      methodSplit: [...methodMap.values()].sort((a, b) => b.total - a.total),
      tagSplit: [...tagMap.values()].sort((a, b) => b.total - a.total),
      monthly,
      timeline: payments.slice(0, 100),
    },
    attendance: {
      totalVisits: visits.length,
      streak,
      avgDurationMinutes: durations.length
        ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
        : 0,
      lastVisit: visits[0] || null,
      weekly,
      days: visits.slice(0, 366).map((a) => ({
        date: a.date, status: a.status, durationMinutes: Number(a.durationMinutes) || 0,
      })),
      recent: visits.slice(0, 30),
    },
    membership: {
      joinedAt: student.createdAt || student.subscriptionStart || null,
      subscriptionStart: student.subscriptionStart || null,
      subscriptionEnd: student.subscriptionEnd || null,
      plan: student.plan || null,
      status: student.status || null,
      events,
    },
    dietPlan: (req.user?.isSuperAdmin || hasFeature(req.tenant, 'diet')) && student.dietPlan && (student.dietPlan.title || student.dietPlan.details || student.dietPlan.caloriesTarget)
      ? student.dietPlan
      : null,
    notices,
  });
});

// POST /api/students
export const createStudent = asyncHandler(async (req, res) => {
  // Plan member cap (tenant limit override wins over plan limit).
  const { maxMembers } = effectiveLimits(req.tenant);
  if (maxMembers !== null) {
    const memberCount = await Student.countDocuments({ tenantId: req.tenantId });
    if (memberCount >= maxMembers) {
      throw new ApiError(
        403,
        `Plan limit reached: this workspace allows ${maxMembers} members on the ${getPlan(req.tenant?.plan).name} plan. Upgrade the plan to add more members.`
      );
    }
  }
  const { name, parentName, parentPhone } = req.body || {};
  if (typeof name !== 'string' || typeof parentName !== 'string' || !name.trim() || !parentName.trim() || !parentPhone) {
    throw new ApiError(400, 'Name, parent/contact name and phone are required');
  }

  if (name.trim().length > 120 || parentName.trim().length > 120) {
    throw new ApiError(400, 'Name must be 120 characters or less');
  }
  validateStudentEnums(req.body);
  const validPhone = cleanAndValidatePhone(parentPhone, 'Contact number');

  const { fees, plan, start, end, subjectIds } = await buildFeeAndSubscription(req.body, null, req.tenantId);

  // Auto-generate unique barcode if not supplied (retry on collision)
  let barcode = typeof req.body.barcode === 'string' ? req.body.barcode.trim() : '';
  if (barcode) {
    await assertNoDuplicateIdentity(req.tenantId, validPhone, barcode);
  } else {
    await assertNoDuplicateIdentity(req.tenantId, validPhone, null);
    for (let attempt = 0; attempt < 10 && !barcode; attempt += 1) {
      const candidate = `MBR-${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
      const clash = await Student.findOne({
        tenantId: req.tenantId,
        barcode: new RegExp(`^${escRe(candidate)}$`, 'i'),
      }).select('_id');
      if (!clash) barcode = candidate;
    }
    if (!barcode) throw new ApiError(409, 'Could not generate a unique member ID. Please try again.');
  }

  const created = await Student.create({
    tenantId: req.tenantId,
    name: name.trim(),
    parentName: parentName.trim(),
    emergencyContact: typeof req.body.emergencyContact === 'string' ? req.body.emergencyContact.trim() : '',
    parentPhone: validPhone,
    gender: req.body.gender,
    classPlan: req.body.classPlan,
    subjects: subjectIds,
    baseFee: fees.baseFee,
    subjectsFee: fees.subjectsFee,
    monthlyFee: fees.monthlyFee,
    plan,
    subscriptionStart: start,
    subscriptionEnd: end,
    status: req.body.status || 'active',
    notes: req.body.notes,
    bloodGroup: req.body.bloodGroup || 'Unknown',
    shiftTiming: req.body.shiftTiming || 'General (06:00 AM - 10:00 PM)',
    barcode,
  });

  await logAudit({
    tenantId: req.tenantId,
    user: req.user,
    action: 'member.create',
    entityType: 'Member',
    entityId: created._id,
    description: `Created member ${created.name} (${plan} plan, monthly fee: ${fees.monthlyFee})`,
    changes: { name: created.name, monthlyFee: fees.monthlyFee, plan, barcode },
  });

  const populated = await Student.findOne({ _id: created._id, tenantId: req.tenantId })
    .populate('classPlan')
    .populate('subjects')
    .lean();
  const { reminderLeadDays } = await getSettings(req.tenantId);
  res.status(201).json(decorateStudent(populated, reminderLeadDays, {
    role: req.user?.role, isSuperAdmin: req.user?.isSuperAdmin,
    dues: computeDues(populated, []),
  }));
});

// PUT /api/students/:id
export const updateStudent = asyncHandler(async (req, res) => {
  validateStudentEnums(req.body || {});
  if (req.body.name !== undefined && !String(req.body.name).trim()) {
    throw new ApiError(400, 'Name cannot be blank');
  }
  if (req.body.parentName !== undefined && !String(req.body.parentName).trim()) {
    throw new ApiError(400, 'Parent/contact name cannot be blank');
  }
  const existing = await Student.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!existing) throw new ApiError(404, 'Member not found in your workspace');

  let validPhone = existing.parentPhone;
  if (req.body.parentPhone !== undefined) {
    validPhone = cleanAndValidatePhone(req.body.parentPhone, 'Contact number');
  }

  const pName = req.body.parentName !== undefined ? String(req.body.parentName).trim() : existing.parentName;

  const { fees, plan, start, end, subjectIds } = await buildFeeAndSubscription(
    req.body,
    existing,
    req.tenantId
  );

  if (typeof req.body.barcode === 'string' && req.body.barcode.trim().length > 64) throw new ApiError(400, 'Member ID must be 64 characters or less');
  const nextBarcode =
    req.body.barcode !== undefined
      ? typeof req.body.barcode === 'string'
        ? req.body.barcode.trim()
        : ''
      : existing.barcode;
  await assertNoDuplicateIdentity(req.tenantId, validPhone, nextBarcode || null, existing._id);

  const fields = {
    ...(req.body.name !== undefined && { name: String(req.body.name).trim() }),
    ...(req.body.parentName !== undefined && { parentName: pName }),
    ...(req.body.emergencyContact !== undefined && { emergencyContact: String(req.body.emergencyContact || '').trim() }),
    parentPhone: validPhone,
    ...(req.body.gender !== undefined && { gender: req.body.gender }),
    ...(req.body.classPlan !== undefined && { classPlan: req.body.classPlan }),
    ...(req.body.notes !== undefined && { notes: req.body.notes }),
    ...(req.body.status !== undefined && { status: req.body.status }),
    ...(req.body.bloodGroup !== undefined && { bloodGroup: req.body.bloodGroup }),
    ...(req.body.shiftTiming !== undefined && { shiftTiming: req.body.shiftTiming }),
    ...(req.body.barcode !== undefined && { barcode: nextBarcode }),
    ...(['classPlan', 'subjects', 'plan', 'subscriptionStart', 'subscriptionEnd'].some((k) => req.body[k] !== undefined)
      ? { subjects: subjectIds, baseFee: fees.baseFee, subjectsFee: fees.subjectsFee, monthlyFee: fees.monthlyFee, plan, subscriptionStart: start, subscriptionEnd: end }
      : {}),
  };

  const updated = await Student.findOneAndUpdate(
    { _id: req.params.id, tenantId: req.tenantId, __v: existing.__v },
    { $set: fields, $inc: { __v: 1 } },
    { new: true, runValidators: true }
  )
    .populate('classPlan')
    .populate('subjects')
    .lean();
  if (!updated) throw new ApiError(409, 'Member was updated concurrently — please retry');

  await logAudit({
    tenantId: req.tenantId,
    user: req.user,
    action: 'member.update',
    entityType: 'Member',
    entityId: existing._id,
    description: `Updated member ${updated.name}`,
    changes: {
      before: {
        name: existing.name, status: existing.status, monthlyFee: existing.monthlyFee,
        plan: existing.plan, subscriptionStart: existing.subscriptionStart,
        subscriptionEnd: existing.subscriptionEnd,
      },
      after: {
        name: updated.name, status: updated.status, monthlyFee: updated.monthlyFee,
        plan: updated.plan, subscriptionStart: updated.subscriptionStart,
        subscriptionEnd: updated.subscriptionEnd,
      },
    },
  });

  const { reminderLeadDays } = await getSettings(req.tenantId);
  const payments = await Payment.find({
    tenantId: req.tenantId, student: updated._id, ...duesPaymentWindow(),
  }).select('student amount forMonth paidAt createdAt tag customTag method').lean();
  res.json(decorateStudent(updated, reminderLeadDays, {
    role: req.user?.role, isSuperAdmin: req.user?.isSuperAdmin,
    dues: computeDues(updated, payments),
  }));
});

// DELETE /api/students/:id  — cascades payments + reminder logs
export const deleteStudent = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!student) throw new ApiError(404, 'Member not found in your workspace');

  await Promise.all([
    Payment.deleteMany({ student: student._id, tenantId: req.tenantId }),
    ReminderLog.deleteMany({ student: student._id, tenantId: req.tenantId }),
    Attendance.deleteMany({ studentId: student._id, tenantId: req.tenantId }),
    student.deleteOne(),
  ]);

  await logAudit({
    tenantId: req.tenantId,
    user: req.user,
    action: 'member.delete',
    entityType: 'Member',
    entityId: student._id,
    description: `Deleted member ${student.name} and related history`,
  });

  res.json({ message: 'Record and related data deleted' });
});
