import Payment from '../models/Payment.js';
import Student from '../models/Student.js';
import DiscountCode from '../models/DiscountCode.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { addMonths, planToMonths, isExpired } from '../utils/subscription.js';
import { istParts } from '../utils/dates.js';
import { monthKey } from '../utils/dates.js';
import { logAudit } from '../services/auditService.js';

// GET /api/payments?student=&from=&to=&method=&limit=
export const listPayments = asyncHandler(async (req, res) => {
  const { student, from, to, method, limit } = req.query;
  const filter = { tenantId: req.tenantId };
  if (student) filter.student = student;
  if (method) filter.method = method;
  if (from || to) {
    filter.paidAt = {};
    if (from) filter.paidAt.$gte = new Date(from);
    if (to) filter.paidAt.$lte = new Date(to);
  }

  const payments = await Payment.find(filter)
    .populate({ path: 'student', select: 'name parentName classPlan', populate: { path: 'classPlan', select: 'name' } })
    .sort({ paidAt: -1 })
    .limit(Number(limit) || 200)
    .lean();

  res.json(payments);
});

// GET /api/students/:id/payments
export const getStudentPayments = asyncHandler(async (req, res) => {
  const payments = await Payment.find({ student: req.params.id, tenantId: req.tenantId })
    .sort({ paidAt: -1 })
    .lean();
  res.json(payments);
});

// POST /api/payments
// body: { student, amount, method, forMonth, note, paidAt, renew, renewPlan, restartDate }
export const createPayment = asyncHandler(async (req, res) => {
  const {
    student: studentId,
    amount,
    method,
    forMonth,
    note,
    paidAt,
    renew,
    renewPlan,
    restartDate,
    discountCode,
    discountAmount = 0,
    originalAmount,
  } = req.body;

  if (!studentId) throw new ApiError(400, 'Student is required');
  if (amount === undefined || Number(amount) < 0) {
    throw new ApiError(400, 'A valid amount is required');
  }

  const student = await Student.findOne({ _id: studentId, tenantId: req.tenantId });
  if (!student) throw new ApiError(404, 'Student not found');

  // If a discount code was redeemed, bump its usage
  if (discountCode) {
    await DiscountCode.findOneAndUpdate(
      { tenantId: req.tenantId, code: String(discountCode).trim().toUpperCase() },
      { $inc: { usageCount: 1 } }
    );
  }

  const when = paidAt ? new Date(paidAt) : new Date();
  if (Number.isNaN(when.getTime())) throw new ApiError(400, 'Invalid payment date');
  if (forMonth !== undefined && forMonth !== '' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(forMonth))) {
    throw new ApiError(400, 'forMonth must be YYYY-MM');
  }

  const payment = await Payment.create({
    tenantId: req.tenantId,
    student: student._id,
    amount: Number(amount),
    method: method || 'cash',
    forMonth: forMonth || monthKey(when),
    note,
    paidAt: when,
    renewed: Boolean(renew),
    discountCode: typeof discountCode === 'string' ? discountCode.trim().toUpperCase() : '',
    discountAmount: Number(discountAmount) || 0,
    originalAmount: originalAmount !== undefined ? Number(originalAmount) : Number(amount),
  });

  // Optionally extend or restart the subscription (renewal).
  if (renew) {
    const plan = renewPlan || student.plan || 'monthly';
    const planMonths = planToMonths(plan);

    if (restartDate) {
      // User entered an explicit restart date: anchor to this new date
      const restart = new Date(restartDate);
      if (Number.isNaN(restart.getTime())) throw new ApiError(400, 'Invalid restart date');
      student.subscriptionStart = restart;
      student.subscriptionEnd = addMonths(restart, planMonths, istParts(restart).day);
    } else {
      // Standard renewal: extend from whichever is later — today or the current end date —
      // anchored to the student's joining day.
      // IST calendar: renewing on the expiry day itself extends from the
      // current end date, not from today.
      const base =
        student.subscriptionEnd && !isExpired(student.subscriptionEnd)
          ? new Date(student.subscriptionEnd)
          : new Date();
      const anchorDay = student.subscriptionStart
        ? istParts(student.subscriptionStart).day
        : undefined;
      student.subscriptionEnd = addMonths(base, planMonths, anchorDay);
    }

    student.plan = plan;
    student.status = 'active';
    await student.save();
  }

  await logAudit({
    tenantId: req.tenantId,
    user: req.user,
    action: 'payment.create',
    entityType: 'Payment',
    entityId: payment._id,
    description: `Recorded payment of ₹${amount} (${payment.method}) for member ${student.name}${renew ? ' (Renewed)' : ''}`,
    changes: { amount: Number(amount), method: payment.method, renewed: Boolean(renew), member: student.name },
  });

  res.status(201).json(payment);
});

// DELETE /api/payments/:id
export const deletePayment = asyncHandler(async (req, res) => {
  const deleted = await Payment.findOneAndDelete({ _id: req.params.id, tenantId: req.tenantId });
  if (!deleted) throw new ApiError(404, 'Payment not found');

  await logAudit({
    tenantId: req.tenantId,
    user: req.user,
    action: 'payment.delete',
    entityType: 'Payment',
    entityId: deleted._id,
    description: `Deleted payment record of ₹${deleted.amount}`,
    changes: { amount: deleted.amount, method: deleted.method },
  });

  res.json({ message: 'Payment deleted' });
});
