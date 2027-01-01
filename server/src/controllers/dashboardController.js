import mongoose from 'mongoose';
import Student from '../models/Student.js';
import Payment from '../models/Payment.js';
import ClassPlan from '../models/ClassPlan.js';
import Attendance from '../models/Attendance.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { decorateStudent } from '../utils/decorate.js';
import { subscriptionStatus } from '../utils/subscription.js';
import {
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  lastMonths,
  todayString,
  addDaysToDateString,
  monthKey,
} from '../utils/dates.js';
import { getSettings } from '../services/settingsService.js';
import { computeDues, groupPaymentsByStudent, duesPaymentWindow } from '../utils/dues.js';
import { clampLimit } from '../utils/validate.js';
import { istParts } from '../utils/dates.js';

const PRESENT_STATUSES = ['present', 'late', 'half_day'];

async function sumPayments(tenantId, match) {
  const query = { ...match };
  if (tenantId) {
    query.tenantId = new mongoose.Types.ObjectId(String(tenantId));
  }
  const [agg] = await Payment.aggregate([
    { $match: query },
    { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: { $cond: [{ $gt: ['$amount', 0] }, 1, 0] } } } },
  ]);
  return { total: agg?.total || 0, count: agg?.count || 0 };
}

// GET /api/dashboard/summary
export const getSummary = asyncHandler(async (req, res) => {
  const tenantId = req.tenantId;
  const settings = await getSettings(tenantId);
  const leadDays = settings.reminderLeadDays;
  const now = new Date();

  const students = await Student.find({ tenantId }).select('status monthlyFee plan subscriptionStart subscriptionEnd fees').lean();
  const active = students.filter((s) => s.status === 'active');

  const expectedMonthly = active.reduce((sum, s) => sum + (s.monthlyFee || 0), 0);
  const expectedAnnual = expectedMonthly * 12;

  const month = await sumPayments(tenantId, {
    paidAt: { $gte: startOfMonth(now), $lte: endOfMonth(now) },
  });
  const year = await sumPayments(tenantId, {
    paidAt: { $gte: startOfYear(now), $lte: endOfYear(now) },
  });
  const allTime = await sumPayments(tenantId, {});

  // Per-student dues via the billing-coverage model (utils/dues):
  // quarterly/annual members who paid for their cycle are not in dues,
  // expired members owe the renewal fee, advance payments carry forward.
  const duesPayments = await Payment.find({ tenantId, ...duesPaymentWindow(now) })
    .select('student amount forMonth paidAt createdAt tag customTag method')
    .lean();
  const paymentsByStudent = groupPaymentsByStudent(duesPayments);

  let pendingThisMonth = 0;
  let studentsPaid = 0;
  let studentsDue = 0;
  for (const s of active) {
    const due = computeDues(s, paymentsByStudent.get(String(s._id)) || [], now).amountDue;
    pendingThisMonth += due;
    if (due === 0) studentsPaid += 1;
    else studentsDue += 1;
  }

  // Subscription buckets: active members only (paused/inactive are
  // reported separately instead of inflating active/expired).
  let subActive = 0;
  let subExpiring = 0;
  let subExpired = 0;
  for (const s of active) {
    const status = subscriptionStatus(s.subscriptionEnd, leadDays);
    if (status === 'expired') subExpired += 1;
    else if (status === 'expiring') subExpiring += 1;
    else subActive += 1;
  }

  // Attendance Analytics (Daily, Weekly, Monthly)
  const todayStr = todayString();
  const sevenDaysAgoStr = addDaysToDateString(todayStr, -6); // last 7 IST days incl. today
  const monthStartStr = `${monthKey(now)}-01`;

  const presentFilter = { status: { $in: PRESENT_STATUSES } };
  const [dailyAtt, weeklyAtt, monthlyAtt, insideNow, uniqueTodayStudents] = await Promise.all([
    Attendance.countDocuments({ tenantId, date: todayStr, ...presentFilter }),
    Attendance.countDocuments({ tenantId, date: { $gte: sevenDaysAgoStr, $lte: todayStr }, ...presentFilter }),
    Attendance.countDocuments({ tenantId, date: { $gte: monthStartStr, $lte: todayStr }, ...presentFilter }),
    Attendance.countDocuments({
      tenantId, date: todayStr, ...presentFilter,
      $or: [{ checkOut: null }, { checkOut: { $exists: false } }],
    }),
    Attendance.distinct('studentId', { tenantId, date: todayStr, ...presentFilter }),
  ]);

  const uniqueTodayCount = uniqueTodayStudents ? uniqueTodayStudents.length : 0;
  const attendanceRate = active.length > 0 ? Math.min(100, Math.round((uniqueTodayCount / active.length) * 100)) : 0;

  res.json({
    institute: settings.instituteName,
    currency: settings.currency,
    leadDays,
    students: {
      total: students.length,
      active: active.length,
      inactive: students.length - active.length,
    },
    money: {
      expectedMonthly,
      collectedThisMonth: month.total,
      pendingThisMonth,
      expectedAnnual,
      collectedThisYear: year.total,
      // Pending for the part of the year already elapsed (was: full-year
      // expectation minus collections, counting future months as pending).
      // Elapsed-year expectation minus collections (NOT dues pending).
      pendingYearly: Math.max(0, expectedMonthly * istParts(now).month - year.total),
      projectedAnnual: expectedAnnual,
      collectedYTD: year.total,
      duesPending: pendingThisMonth,
      duesPendingMembers: studentsDue,
      pendingAnnualFullYear: Math.max(0, expectedAnnual - year.total),
      collectedAllTime: allTime.total,
      paymentsThisMonth: month.count,
    },
    collection: {
      studentsPaid,
      studentsDue,
    },
    subscriptions: {
      active: subActive,
      expiring: subExpiring,
      expired: subExpired,
      paused: students.filter((s) => s.status === 'paused').length,
      inactive: students.filter((s) => s.status === 'inactive').length,
    },
    attendance: {
      daily: dailyAtt,
      uniqueToday: uniqueTodayCount,
      rate: attendanceRate,
      weekly: weeklyAtt,
      monthly: monthlyAtt,
      insideNow,
    },
  });
});

// GET /api/dashboard/charts
export const getCharts = asyncHandler(async (req, res) => {
  const tenantId = req.tenantId;
  const settings = await getSettings(tenantId);
  const leadDays = settings.reminderLeadDays;
  const now = new Date();

  // Monthly collection trend (last 6 months)
  const months = lastMonths(6, now);
  const monthlyCollection = await Promise.all(
    months.map(async (m) => {
      const { total } = await sumPayments(tenantId, { paidAt: { $gte: m.start, $lte: m.end } });
      return { label: m.label, month: m.key, total };
    })
  );

  // Students per class
  const classMatch = tenantId ? { tenantId: new mongoose.Types.ObjectId(String(tenantId)) } : {};
  const [byClass, classes, students] = await Promise.all([
    Student.aggregate([
      { $match: classMatch },
      { $group: { _id: '$classPlan', count: { $sum: 1 } } },
    ]),
    ClassPlan.find({ tenantId }).sort({ order: 1 }).lean(),
    Student.find({ tenantId, status: 'active' }).select('subscriptionEnd status monthlyFee').lean(),
  ]);
  const countMap = new Map(byClass.map((b) => [String(b._id), b.count]));
  const studentsByClass = classes
    .map((c) => ({ name: c.name, count: countMap.get(String(c._id)) || 0 }))
    .filter((c) => c.count > 0);

  // Subscription breakdown
  const breakdown = { active: 0, expiring: 0, expired: 0 };
  for (const s of students) {
    const status = subscriptionStatus(s.subscriptionEnd, leadDays);
    breakdown[status === 'unknown' ? 'active' : status] += 1;
  }

  // Attendance Trend (Last 7 Days)
  const last7Days = [];
  const todayStr = todayString();
  for (let i = 6; i >= 0; i--) {
    const dateStr = addDaysToDateString(todayStr, -i);
    const [y, m, d] = dateStr.split('-').map(Number);
    const dayLabel = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    last7Days.push({ date: dateStr, label: dayLabel });
  }

  const attendanceTrend = await Promise.all(
    last7Days.map(async (day) => {
      const count = await Attendance.countDocuments({ tenantId, date: day.date, status: { $in: PRESENT_STATUSES } });
      return { date: day.date, day: day.label, count };
    })
  );

  res.json({
    monthlyCollection,
    studentsByClass,
    subscriptionBreakdown: [
      { name: 'Active', value: breakdown.active, key: 'active' },
      { name: 'Expiring', value: breakdown.expiring, key: 'expiring' },
      { name: 'Expired', value: breakdown.expired, key: 'expired' },
    ],
    attendanceTrend,
  });
});

// GET /api/dashboard/expiring?within=&limit=
export const getExpiring = asyncHandler(async (req, res) => {
  const tenantId = req.tenantId;
  const settings = await getSettings(tenantId);
  const leadDays = settings.reminderLeadDays || 7;
  // If 'within' query param is not explicitly given, default to reminderLeadDays
  const withinRaw = req.query.within !== undefined ? Number(req.query.within) : leadDays;
  const within = Number.isFinite(withinRaw) ? Math.min(365, Math.max(0, withinRaw)) : leadDays;
  const limit = clampLimit(req.query.limit, 100, 500);

  const students = await Student.find({ tenantId, status: 'active' })
    .populate('classPlan')
    .populate('subjects')
    .lean();

  const duesPayments = await Payment.find({ tenantId, ...duesPaymentWindow() })
    .select('student amount forMonth paidAt createdAt tag customTag method').lean();
  const paymentsByStudent = groupPaymentsByStudent(duesPayments);
  let decorated = students
    .map((s) => decorateStudent(s, leadDays, {
      role: req.user?.role, isSuperAdmin: req.user?.isSuperAdmin,
      dues: computeDues(s, paymentsByStudent.get(String(s._id)) || []),
    }))
    .filter((s) => s.remainingDays !== null && s.remainingDays >= 0 && s.remainingDays <= within)
    .sort((a, b) => a.remainingDays - b.remainingDays);

  res.json(decorated.slice(0, limit));
});

// GET /api/dashboard/dues?limit=
// Members with money due under the billing-coverage model, most
// overdue first (then largest amount, then name).
// This is the authoritative dues list (client must not recompute from a
// truncated payments page).
export const getDues = asyncHandler(async (req, res) => {
  const tenantId = req.tenantId;
  const settings = await getSettings(tenantId);
  const limit = clampLimit(req.query.limit, 500, 2000);
  const [students, payments] = await Promise.all([
    Student.find({ tenantId, status: 'active' }).populate('classPlan', 'name').lean(),
    Payment.find({ tenantId, ...duesPaymentWindow() })
      .select('student amount forMonth paidAt createdAt tag customTag method')
      .lean(),
  ]);
  const paymentsByStudent = groupPaymentsByStudent(payments);
  const all = students
    .map((s) => {
      const d = computeDues(s, paymentsByStudent.get(String(s._id)) || []);
      return {
        ...decorateStudent(s, settings.reminderLeadDays, {
          role: req.user?.role, isSuperAdmin: req.user?.isSuperAdmin, dues: d,
        }),
        amountDue: d.amountDue,
        dueLabel: d.dueLabel,
        duesStatus: d.status,
        duesStatusLabel: d.statusLabel,
        duesMessage: d.message,
        lastFee: d.lastFee,
        lastFeeLabel: d.lastFeeLabel,
        nextDue: d.nextDue,
        nextDueLabel: d.nextDueLabel,
        periodFee: d.periodFee,
        expired: d.expired,
        extendedWithoutFee: Boolean(d.extendedWithoutFee),
        duesDueSoon: Boolean(d.dueSoon),
        duesOverdueDays: d.overdueDays ?? null,
        duesOverdueLabel: d.overdueLabel || '',
      };
    });
  const dues = all.filter((s) => s.amountDue > 0)
    .sort((a, b) => (b.duesOverdueDays ?? -1) - (a.duesOverdueDays ?? -1)
      || b.amountDue - a.amountDue
      || String(a.name).localeCompare(String(b.name)));
  // Due soon = current cycle paid, next cycle falls due within 7 days.
  // Surfaced for collection, but NOT counted in totalDue (not yet due).
  const dueSoon = all.filter((s) => s.amountDue === 0
    && (s.duesStatus === 'due_soon' || s.duesDueSoon))
    .sort((a, b) => String(a.nextDue?.date || '').localeCompare(String(b.nextDue?.date || '')));
  // Upcoming = next cycle falls due within 30 days, nothing owed yet.
  // Due-soon (<=7 days) is the urgent subset; neither is in totalDue.
  const upcoming = all.filter((s) => s.amountDue === 0 && s.nextDue?.date
    && s.nextDue.daysUntil >= 0 && s.nextDue.daysUntil <= 30)
    .sort((a, b) => a.nextDue.daysUntil - b.nextDue.daysUntil
      || String(a.name).localeCompare(String(b.name)));
  res.json({
    dues: dues.slice(0, limit),
    dueSoon: dueSoon.slice(0, limit),
    upcoming: upcoming.slice(0, limit),
    totalDue: dues.reduce((sum, s) => sum + s.amountDue, 0),
    membersDue: dues.length,
    membersDueSoon: dueSoon.length,
    membersUpcoming: upcoming.length,
  });
});
