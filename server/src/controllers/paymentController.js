import Payment from '../models/Payment.js';
import Student from '../models/Student.js';
import DiscountCode from '../models/DiscountCode.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { addMonths, planToMonths, isExpired, remainingDays, PLAN_MONTHS } from '../utils/subscription.js';
import { istParts, monthKey, parseBusinessDateInput, businessDayRange, todayString } from '../utils/dates.js';
import { logAudit } from '../services/auditService.js';
import { getSettings } from '../services/settingsService.js';
import { clampLimit, requireFiniteNumber, optionalFiniteNumber, requireValidDate } from '../utils/validate.js';
import { computeDues, duesPaymentWindow } from '../utils/dues.js';

const METHODS = ['cash', 'upi', 'card', 'bank', 'other'];

// GET /api/payments?student=&from=&to=&method=&limit=
export const listPayments = asyncHandler(async (req, res) => {
  const { student, from, to, method, limit } = req.query;
  const filter = { tenantId: req.tenantId };
  if (student) filter.student = student;
  if (method) {
    if (!METHODS.includes(method)) throw new ApiError(400, `method must be one of: ${METHODS.join(', ')}`);
    filter.method = method;
  }
  if (from || to) {
    filter.paidAt = {};
    // Date-only bounds mean whole IST days (a bare 'YYYY-MM-DD' parsed as
    // UTC midnight would drop that IST day's payments from the range).
    if (from) filter.paidAt.$gte = businessDayRange(from)?.start || requireValidDate(from, 'from date');
    if (to) filter.paidAt.$lte = businessDayRange(to)?.end || requireValidDate(to, 'to date');
  }

  const payments = await Payment.find(filter)
    .populate({ path: 'student', select: 'name parentName classPlan', populate: { path: 'classPlan', select: 'name' } })
    .sort({ paidAt: -1 })
    .limit(clampLimit(limit, 200, 1000))
    .lean();

  res.json(payments);
});

// GET /api/students/:id/payments
export const getStudentPayments = asyncHandler(async (req, res) => {
  const payments = await Payment.find({ student: req.params.id, tenantId: req.tenantId })
    .sort({ paidAt: -1 })
    .limit(clampLimit(req.query.limit, 200, 1000))
    .lean();
  res.json(payments);
});

/** Server-side discount computation; throws 400 for unusable codes. */
export function computeDiscountAmount(discount, billAmount) {
  if (!discount.isActive) throw new ApiError(400, 'Discount code is inactive');
  if (discount.validTill && new Date(discount.validTill) < new Date()) {
    throw new ApiError(400, 'Discount code has expired');
  }
  if (discount.usageLimit > 0 && discount.usageCount >= discount.usageLimit) {
    throw new ApiError(400, 'Discount code usage limit exceeded');
  }
  if (discount.minOrderAmount > 0 && billAmount < discount.minOrderAmount) {
    throw new ApiError(400, `Minimum bill amount of ₹${discount.minOrderAmount} required to use this code`);
  }
  let amount;
  if (discount.discountType === 'percentage') {
    amount = (billAmount * Math.min(100, Math.max(0, discount.value))) / 100;
    if (discount.maxDiscountAmount > 0) amount = Math.min(amount, discount.maxDiscountAmount);
  } else {
    amount = Math.min(discount.value, billAmount);
  }
  return Math.round(Math.max(0, amount));
}

// POST /api/payments
// body: { student, amount, method, forMonth, note, paidAt, renew, renewPlan,
//         restartDate, discountCode, discountAmount, originalAmount,
//         idempotencyKey }  (or Idempotency-Key header)
//
// - Idempotent: same key (per tenant) returns the original payment, no
//   double-record / double-renew / double discount usage.
// - Discount codes are verified + priced server-side; usage is claimed
//   atomically and rolled back if the payment does not complete.
// - Collect auto-renew: when `renew` is not sent at all (mobile collect
//   sheet) and the member is expired or expiring within the tenant lead
//   days and the amount (incl. discount) covers the full plan fee, the
//   subscription is extended by the plan duration. An explicit
//   renew:false is respected.
export const createPayment = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const {
    student: studentId,
    method,
    forMonth,
    note,
    paidAt,
    renew,
    renewPlan,
    restartDate,
    renewUntil,
    discountCode,
  } = body;

  if (!studentId || typeof studentId !== 'string') throw new ApiError(400, 'Student is required');
  const amount = requireFiniteNumber(body.amount, 'Amount', { min: 0, max: 10000000 });
  if (amount <= 0) throw new ApiError(400, 'Amount must be greater than 0');
  if (method !== undefined && !METHODS.includes(method)) {
    throw new ApiError(400, `method must be one of: ${METHODS.join(', ')}`);
  }
  if (note !== undefined && (typeof note !== 'string' || note.length > 500)) {
    throw new ApiError(400, 'note must be text of 500 characters or less');
  }
  // A payment cannot be dated in the future: a future paidAt lands in the
  // month collection but never in 'Collected today' (prod 1 Jan 2027:
  // paidAt 15 Jan, created 1 Jan). Date-only input = that IST day.
  const parsedPaidAt = paidAt ? parseBusinessDateInput(paidAt) : null;
  if (paidAt && !parsedPaidAt) throw new ApiError(400, 'Invalid payment date');
  if (parsedPaidAt && parsedPaidAt.dateString > todayString()) {
    throw new ApiError(400, 'Payment date cannot be in the future');
  }
  const when = parsedPaidAt ? parsedPaidAt.date : new Date();
  if (forMonth !== undefined && forMonth !== '' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(forMonth))) {
    throw new ApiError(400, 'forMonth must be YYYY-MM');
  }
  if (renewPlan !== undefined && !PLAN_MONTHS[renewPlan]) {
    throw new ApiError(400, `renewPlan must be one of: ${Object.keys(PLAN_MONTHS).join(', ')}`);
  }
  const restart = restartDate ? requireValidDate(restartDate, 'restart date') : null;
  const renewUntilDate = renewUntil ? requireValidDate(renewUntil, 'renew until date') : null;

  const rawKey = req.headers['idempotency-key'] || body.idempotencyKey || body.clientRequestId || '';
  const idempotencyKey = typeof rawKey === 'string' ? rawKey.trim().slice(0, 128) : '';
  if (rawKey && !idempotencyKey) throw new ApiError(400, 'Invalid idempotency key');

  // Idempotent replay: return the original, change nothing.
  if (idempotencyKey) {
    const existing = await Payment.findOne({ tenantId: req.tenantId, idempotencyKey }).lean();
    if (existing) {
      return res.status(200).json({ ...existing, idempotentReplay: true });
    }
  }

  const student = await Student.findOne({ _id: studentId, tenantId: req.tenantId });
  if (!student) throw new ApiError(404, 'Student not found');

  // --- Discount: verify + price server-side (never trust client math) ---
  let discount = null;
  let discountAmount = 0;
  let originalAmount = optionalFiniteNumber(body.originalAmount, 'originalAmount', amount, { min: 0, max: 10000000 });
  if (discountCode) {
    if (typeof discountCode !== 'string') throw new ApiError(400, 'Invalid discount code');
    discount = await DiscountCode.findOne({
      tenantId: req.tenantId,
      code: discountCode.trim().toUpperCase(),
    });
    if (!discount) throw new ApiError(400, 'Invalid discount code');
    // Bill amount the discount applies to: explicit original, else
    // amount + client-claimed discount, else the amount itself.
    const claimedDiscount = optionalFiniteNumber(body.discountAmount, 'discountAmount', 0, { min: 0 });
    const billAmount = body.originalAmount !== undefined ? originalAmount : amount + claimedDiscount;
    discountAmount = computeDiscountAmount(discount, billAmount);
    originalAmount = billAmount;
    const expectedFinal = Math.max(0, billAmount - discountAmount);
    if (Math.abs(amount - expectedFinal) > 1) {
      throw new ApiError(
        400,
        `Amount does not match discount ${discount.code}: expected ₹${expectedFinal} after ₹${discountAmount} off ₹${billAmount}`
      );
    }
  } else {
    // No code: a claimed discount without a code is not honoured.
    discountAmount = 0;
    if (body.originalAmount === undefined) originalAmount = amount;
  }

  // --- Renewal decision (validated before any mutation) ---
  const plan = renewPlan || student.plan || 'monthly';
  const planMonths = planToMonths(plan);
  const renewalFee = (Number(student.monthlyFee) || 0) * planMonths;
  const daysLeft = remainingDays(student.subscriptionEnd);
  const expired = daysLeft !== null && daysLeft < 0;
  let shouldRenew = Boolean(renew);
  let autoRenewed = false;
  if (renew === undefined && student.status === 'active' && renewalFee > 0) {
    const settings = await getSettings(req.tenantId);
    const leadDays = Number(settings.reminderLeadDays) || 7;
    const coversFee = amount + discountAmount >= renewalFee - 1;
    let dueForRenewal = expired;
    if (!expired && daysLeft !== null && daysLeft <= leadDays) {
      // Expiring soon: this payment is a renewal only if the current
      // cycle is already paid up. If they still owe for the current
      // cycle, the payment settles arrears and must not extend coverage.
      const prior = await Payment.find({
        tenantId: req.tenantId, student: student._id, ...duesPaymentWindow(),
      }).lean();
      dueForRenewal = computeDues(student, prior).amountDue <= 0;
    }
    if (dueForRenewal && coversFee) {
      shouldRenew = true;
      autoRenewed = true;
    }
  }

  // Claim discount usage atomically (limit-safe); rolled back on failure
  // so usage only ever counts successful payments.
  let discountClaimed = false;
  if (discount) {
    const claimed = await DiscountCode.findOneAndUpdate(
      {
        _id: discount._id,
        tenantId: req.tenantId,
        isActive: true,
        $or: [{ usageLimit: 0 }, { usageLimit: { $exists: false } }, { $expr: { $lt: ['$usageCount', '$usageLimit'] } }],
      },
      { $inc: { usageCount: 1 } },
      { new: true }
    );
    if (!claimed) throw new ApiError(400, 'Discount code usage limit exceeded');
    discountClaimed = true;
  }

  let payment;
  try {
    payment = await Payment.create({
      tenantId: req.tenantId,
      student: student._id,
      amount,
      method: method || 'cash',
      forMonth: forMonth || monthKey(when),
      note,
      paidAt: when,
      renewed: shouldRenew,
      discountCode: discount ? discount.code : '',
      discountAmount,
      originalAmount,
      idempotencyKey,
    });

    if (shouldRenew) {
      if (renewUntilDate) {
        student.subscriptionEnd = renewUntilDate;
      } else if (restart) {
        student.subscriptionStart = restart;
        student.subscriptionEnd = addMonths(restart, planMonths, istParts(restart).day);
      } else {
        // Extend from current end when still valid (early renewal keeps
        // paid days), from today when expired. Anchored to joining day.
        const wasExpired = !student.subscriptionEnd || isExpired(student.subscriptionEnd);
        const base = wasExpired ? new Date() : new Date(student.subscriptionEnd);
        // Expired: full plan duration from today (anchoring to the old
        // joining day would grant less than the paid duration).
        // Early renewal: extend from current end, anchored to joining day.
        const anchorDay = wasExpired
          ? istParts(base).day
          : student.subscriptionStart
            ? istParts(student.subscriptionStart).day
            : undefined;
        student.subscriptionEnd = addMonths(base, planMonths, anchorDay);
      }
      student.plan = plan;
      student.status = 'active';
      await student.save();
    }
  } catch (err) {
    // Roll back partial work: no payment row, no discount usage.
    if (payment?._id) await Payment.deleteOne({ _id: payment._id }).catch(() => {});
    if (discountClaimed) {
      await DiscountCode.updateOne({ _id: discount._id }, { $inc: { usageCount: -1 } }).catch(() => {});
    }
    // Concurrent duplicate with the same idempotency key won the race.
    if (err.code === 11000 && idempotencyKey) {
      const existing = await Payment.findOne({ tenantId: req.tenantId, idempotencyKey }).lean();
      if (existing) return res.status(200).json({ ...existing, idempotentReplay: true });
    }
    throw err;
  }

  await logAudit({
    tenantId: req.tenantId,
    user: req.user,
    action: 'payment.create',
    entityType: 'Payment',
    entityId: payment._id,
    description: `Recorded payment of ₹${amount} (${payment.method}) for member ${student.name}${shouldRenew ? ' (Renewed)' : ''}`,
    changes: {
      amount, method: payment.method, renewed: shouldRenew, autoRenewed,
      member: student.name, discountCode: discount?.code || '', discountAmount,
      subscriptionEnd: student.subscriptionEnd,
    },
    ip: req.ip,
  });

  res.status(201).json({
    ...payment.toObject(),
    autoRenewed,
    subscriptionEnd: student.subscriptionEnd,
  });
});

// DELETE /api/payments/:id
export const deletePayment = asyncHandler(async (req, res) => {
  const deleted = await Payment.findOneAndDelete({ _id: req.params.id, tenantId: req.tenantId });
  if (!deleted) throw new ApiError(404, 'Payment not found');

  // Give the discount usage back (floor at 0 via conditional update).
  if (deleted.discountCode) {
    await DiscountCode.updateOne(
      { tenantId: req.tenantId, code: deleted.discountCode, usageCount: { $gt: 0 } },
      { $inc: { usageCount: -1 } }
    ).catch(() => {});
  }

  await logAudit({
    tenantId: req.tenantId,
    user: req.user,
    action: 'payment.delete',
    entityType: 'Payment',
    entityId: deleted._id,
    description: `Deleted payment record of ₹${deleted.amount}`,
    changes: { amount: deleted.amount, method: deleted.method, wasRenewal: Boolean(deleted.renewed) },
    ip: req.ip,
  });

  res.json({ message: 'Payment deleted' });
});
