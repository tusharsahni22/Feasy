import crypto from 'node:crypto';
import Payment from '../models/Payment.js';
import Student from '../models/Student.js';
import DiscountCode from '../models/DiscountCode.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { addMonths, planToMonths, isExpired, remainingDays, PLAN_MONTHS } from '../utils/subscription.js';
import { businessDateString, istParts, istToDate, monthKey, parseBusinessDateInput, parseDateString, businessDayRange, todayString } from '../utils/dates.js';
import { logAudit } from '../services/auditService.js';
import { getSettings } from '../services/settingsService.js';
import { clampLimit, requireFiniteNumber, optionalFiniteNumber, requireValidDate } from '../utils/validate.js';
import { computeDues, duesPaymentWindow } from '../utils/dues.js';
import { hasFeature } from '../config/plans.js';

const METHODS = ['cash', 'upi', 'card', 'bank', 'other'];
export const PAYMENT_TAGS = ['on_time', 'late_fee', 'extension', 'extension_without_fee', 'admission', 'other'];

/** Normalise a client tag ('Late fee', 'late-fee', 'extension without fee')
 *  to the stored enum value; '' when absent, null when unrecognised. */
export function normalizePaymentTag(raw) {
  if (raw === undefined || raw === null || raw === '') return '';
  const key = String(raw).trim().toLowerCase().replace(/[\s-]+/g, '_');
  return PAYMENT_TAGS.includes(key) ? key : null;
}

// GET /api/payments?student=&from=&to=&method=&tag=&forMonth=&limit=
export const listPayments = asyncHandler(async (req, res) => {
  const { student, from, to, method, tag, forMonth, limit } = req.query;
  const filter = { tenantId: req.tenantId };
  if (student) filter.student = student;
  if (tag !== undefined && tag !== '') {
    if (tag === 'untagged') filter.$or = [{ tag: '' }, { tag: { $exists: false } }];
    else {
      const normalized = normalizePaymentTag(tag);
      if (!normalized) throw new ApiError(400, `tag must be one of: ${PAYMENT_TAGS.join(', ')}, untagged`);
      filter.tag = normalized;
    }
  }
  if (forMonth !== undefined && forMonth !== '') {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(forMonth))) throw new ApiError(400, 'forMonth must be YYYY-MM');
    filter.forMonth = String(forMonth);
  }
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
    .populate({ path: 'student', select: 'name parentName parentPhone barcode plan monthlyFee subscriptionEnd status remainingDays classPlan', populate: { path: 'classPlan', select: 'name' } })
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
//         extendMode/extendFrom, renewUntil, restartDate, discountCode,
//         discountAmount, originalAmount, idempotencyKey }
//         (or Idempotency-Key header)
//
// Extend modes (server computes the new expiry; client dates are never
// trusted for from_end/from_today):
//   'from_end'   (default/recommended) new expiry = current expiry +
//                plan duration; if already expired, today + duration.
//   'from_today' new expiry = today (IST) + plan duration.
//   'till_date'  new expiry = renewUntil (validated, must extend).
//   'none'       membership date unchanged.
// Legacy: renew:true = from_end, renew:false = none, renewUntil alone =
// till_date, renew omitted = collect auto-renew (from_end when it fires).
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
    tag: rawTag,
    customTag: rawCustomTag,
    note,
    paidAt,
    renew,
    renewPlan,
    restartDate,
    renewUntil,
    discountCode,
  } = body;
  // Normalise extend mode (accept extendMode or extendFrom + aliases).
  const EXTEND_ALIASES = {
    from_end: 'from_end', end: 'from_end', auto: 'from_end',
    from_today: 'from_today', today: 'from_today',
    till_date: 'till_date', custom: 'till_date', till: 'till_date',
    none: 'none', no_extend: 'none',
  };
  const rawExtendMode = body.extendMode ?? body.extendFrom;
  let extendMode = null;
  if (rawExtendMode !== undefined && rawExtendMode !== null && rawExtendMode !== '') {
    extendMode = EXTEND_ALIASES[String(rawExtendMode).trim().toLowerCase()] || null;
    if (!extendMode) {
      throw new ApiError(400, 'extendMode must be one of: from_end, from_today, till_date, none');
    }
  }

  if (!studentId || typeof studentId !== 'string') throw new ApiError(400, 'Student is required');
  // Fee tag first: extension_without_fee is a ₹0 waiver, not a payment —
  // amount is forced to 0 and no payment method is needed.
  const tag = normalizePaymentTag(rawTag);
  if (tag === null) {
    throw new ApiError(400, `tag must be one of: ${PAYMENT_TAGS.join(', ')}`);
  }
  const isFreeExtension = tag === 'extension_without_fee';
  const amount = isFreeExtension
    ? 0
    : Math.round(requireFiniteNumber(body.amount, 'Amount', { min: 0, max: 10000000 }) * 100) / 100;
  if (!isFreeExtension && amount <= 0) throw new ApiError(400, 'Amount must be greater than 0');
  const rawMethod = typeof method === 'string' ? method.trim().toLowerCase() : method;
  if (rawMethod !== undefined && rawMethod !== '' && rawMethod !== 'none'
    && !METHODS.includes(rawMethod)) {
    throw new ApiError(400, `method must be one of: ${METHODS.join(', ')}`);
  }
  const paymentMethod = isFreeExtension
    ? ''
    : (METHODS.includes(rawMethod) ? rawMethod : 'cash');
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
  if (forMonth) {
    const [fy, fm] = String(forMonth).split('-').map(Number);
    const cur = monthKey(new Date()).split('-').map(Number);
    if (Math.abs((fy * 12 + fm) - (cur[0] * 12 + cur[1])) > 13) {
      throw new ApiError(400, 'Fee for month is too far from the current month');
    }
  }
  // The waived cycle is identified by its fee month — required, so the
  // dues engine knows exactly which cycle is covered without fee.
  if (isFreeExtension && !forMonth) {
    throw new ApiError(400, 'Fee for month is required for extension without fee');
  }
  // A custom tag is short free text, only meaningful with tag 'other'.
  let customTag = '';
  if (rawCustomTag !== undefined && rawCustomTag !== null && rawCustomTag !== '') {
    if (typeof rawCustomTag !== 'string' || rawCustomTag.trim().length > 40) {
      throw new ApiError(400, 'customTag must be text of 40 characters or less');
    }
    if (tag !== 'other') {
      throw new ApiError(400, 'customTag is only allowed when tag is other');
    }
    customTag = rawCustomTag.trim();
  }
  if (renewPlan !== undefined && !PLAN_MONTHS[renewPlan]) {
    throw new ApiError(400, `renewPlan must be one of: ${Object.keys(PLAN_MONTHS).join(', ')}`);
  }
  const restart = restartDate ? requireValidDate(restartDate, 'restart date') : null;
  if (restart && businessDateString(restart) > todayString()) throw new ApiError(400, 'Restart date cannot be in the future');
  if (restart && extendMode) throw new ApiError(400, 'Use either restart date or an extend mode, not both');
  // renewUntil is a business (IST) date: date-only input = that IST day.
  const parsedRenewUntil = renewUntil ? parseBusinessDateInput(renewUntil) : null;
  if (renewUntil && !parsedRenewUntil) throw new ApiError(400, 'Invalid renew until date');
  const renewUntilDate = parsedRenewUntil ? parsedRenewUntil.date : null;
  if (extendMode === 'till_date' && !renewUntilDate) {
    throw new ApiError(400, 'Pick the date membership should be valid till');
  }
  if (parsedRenewUntil) {
    const cap = new Date(); cap.setFullYear(cap.getFullYear() + 5);
    if (parsedRenewUntil.date > cap) throw new ApiError(400, 'Renewed-till date is too far in the future (max 5 years)');
  }
  if (!extendMode && renewUntilDate) extendMode = 'till_date';

  const rawKey = req.headers['idempotency-key'] || body.idempotencyKey || body.clientRequestId || '';
  if (rawKey && (typeof rawKey !== 'string' || rawKey.trim().length > 128)) throw new ApiError(400, 'Invalid idempotency key');
  const idempotencyKey = typeof rawKey === 'string' ? rawKey.trim() : '';
  const idempotencyHash = crypto.createHash('sha256').update(JSON.stringify({
    studentId, amount, method: paymentMethod, forMonth: forMonth || '', tag,
    paidAt: parsedPaidAt?.dateString || '', extendMode: extendMode || '', renewUntil: parsedRenewUntil?.dateString || '',
    discountCode: typeof discountCode === 'string' ? discountCode.trim().toUpperCase() : '',
  })).digest('hex');
  if (idempotencyKey) {
    const existing = await Payment.findOne({ tenantId: req.tenantId, idempotencyKey }).lean();
    if (existing) {
      if (existing.idempotencyHash && existing.idempotencyHash !== idempotencyHash) {
        throw new ApiError(409, 'Idempotency key already used for a different payment');
      }
      return res.status(200).json({ ...existing, idempotentReplay: true });
    }
  }

  const student = await Student.findOne({ _id: studentId, tenantId: req.tenantId });
  if (!student) throw new ApiError(404, 'Student not found');

  // --- Discount: verify + price server-side (never trust client math) ---
  let discount = null;
  let discountAmount = 0;
  let originalAmount = isFreeExtension
    ? 0
    : optionalFiniteNumber(body.originalAmount, 'originalAmount', amount, { min: 0, max: 10000000 });
  if (discountCode && isFreeExtension) {
    throw new ApiError(400, 'Discount code cannot be used with extension without fee');
  }
  if (discountCode) {
    if (!req.user?.isSuperAdmin && !hasFeature(req.tenant, 'discounts')) throw new ApiError(403, 'Discounts are not included in your plan');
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
    if (Math.abs(amount - expectedFinal) > 0.01) {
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
  const previousSubscriptionEnd = student.subscriptionEnd || null;
  // Till-date must actually extend: after current expiry when still
  // valid, otherwise after today. Guards against accidentally
  // shortening a membership by picking an earlier date.
  if (extendMode === 'till_date') {
    const floor = !expired && previousSubscriptionEnd
      ? businessDateString(previousSubscriptionEnd)
      : todayString();
    if (parsedRenewUntil.dateString <= floor) {
      throw new ApiError(400, expired || !previousSubscriptionEnd
        ? 'Renewed-till date must be after today'
        : 'Renewed-till date must be after the current expiry');
    }
  }
  let shouldRenew = Boolean(renew);
  let autoRenewed = false;
  if (isFreeExtension && !extendMode && renew === undefined) {
    // A free extension extends by definition (from end date) unless the
    // caller explicitly chose an extend mode / renew:false.
    extendMode = 'from_end';
  }
  if (extendMode) {
    // Explicit user choice in Record fee: honour it as-is.
    shouldRenew = extendMode !== 'none';
  } else if (renew === undefined && student.status === 'active' && renewalFee > 0) {
    const settings = await getSettings(req.tenantId);
    const leadDays = Number(settings.reminderLeadDays) || 7;
    const coversFee = amount + discountAmount >= renewalFee - 0.01;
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
      method: paymentMethod,
      forMonth: forMonth || monthKey(when),
      tag,
      customTag,
      note,
      paidAt: when,
      renewed: shouldRenew,
      discountCode: discount ? discount.code : '',
      discountCodeId: discount ? discount._id : null,
      idempotencyHash,
      previousSubscriptionEnd,
      discountAmount,
      originalAmount,
      idempotencyKey,
    });

    if (shouldRenew) {
      const mode = extendMode || 'from_end';
      if (mode === 'till_date' && renewUntilDate) {
        student.subscriptionEnd = renewUntilDate;
      } else if (restart && !extendMode) {
        student.subscriptionStart = restart;
        student.subscriptionEnd = addMonths(restart, planMonths, istParts(restart).day);
      } else if (mode === 'from_today') {
        // Today (IST) + plan duration, regardless of current expiry.
        const t = parseDateString(todayString());
        const base = istToDate(t.year, t.month, t.day, 12);
        student.subscriptionEnd = addMonths(base, planMonths, t.day);
      } else {
        // From end date: current expiry + plan duration when still
        // valid (early renewal keeps paid days, e.g. expiry 15 Jan +
        // 1 month = 15 Feb); today + duration when already expired.
        const wasExpired = !student.subscriptionEnd || isExpired(student.subscriptionEnd);
        if (wasExpired) {
          const t = parseDateString(todayString());
          const base = istToDate(t.year, t.month, t.day, 12);
          student.subscriptionEnd = addMonths(base, planMonths, t.day);
        } else {
          const base = new Date(student.subscriptionEnd);
          student.subscriptionEnd = addMonths(base, planMonths, istParts(base).day);
        }
      }
      student.plan = plan;
      student.status = 'active';
      const upd = await Student.updateOne(
        { _id: student._id, tenantId: req.tenantId, __v: student.__v },
        { $set: { subscriptionStart: student.subscriptionStart, subscriptionEnd: student.subscriptionEnd, plan, status: 'active' }, $inc: { __v: 1 } }
      );
      if (!upd.modifiedCount) throw Object.assign(new Error('Member was updated concurrently — please retry'), { status: 409 });
      await Payment.updateOne({ _id: payment._id }, { $set: { newSubscriptionEnd: student.subscriptionEnd } });
    }
  } catch (err) {
    // Roll back partial work: no payment row, no discount usage.
    if (payment?._id) await Payment.deleteOne({ _id: payment._id }).catch((e) => console.error('[payment rollback]', e.message));
    if (discountClaimed) {
      await DiscountCode.updateOne({ _id: discount._id }, { $inc: { usageCount: -1 } }).catch((e) => console.error('[discount rollback]', e.message));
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
    description: isFreeExtension
      ? `Extension without fee (₹0) for member ${student.name}, fee month ${payment.forMonth}${shouldRenew ? ' (Extended)' : ''}`
      : `Recorded payment of ₹${amount} (${payment.method}) for member ${student.name}${shouldRenew ? ' (Renewed)' : ''}`,
    changes: {
      amount, method: payment.method, renewed: shouldRenew, autoRenewed,
      forMonth: payment.forMonth, tag: payment.tag, customTag: payment.customTag,
      extendMode: extendMode || (shouldRenew ? 'from_end' : 'none'),
      studentId: String(student._id),
      previousSubscriptionEnd,
      member: student.name, discountCode: discount?.code || '', discountAmount,
      subscriptionEnd: student.subscriptionEnd,
    },
    ip: req.ip,
  });

  res.status(201).json({
    ...payment.toObject(),
    autoRenewed,
    extendMode: extendMode || (shouldRenew ? 'from_end' : 'none'),
    previousSubscriptionEnd,
    subscriptionEnd: student.subscriptionEnd,
  });
});

// DELETE /api/payments/:id
export const deletePayment = asyncHandler(async (req, res) => {
  const deleted = await Payment.findOneAndDelete({ _id: req.params.id, tenantId: req.tenantId });
  if (!deleted) throw new ApiError(404, 'Payment not found');

  if (deleted.discountCodeId || deleted.discountCode) {
    const q = deleted.discountCodeId
      ? { _id: deleted.discountCodeId, tenantId: req.tenantId, usageCount: { $gt: 0 } }
      : { tenantId: req.tenantId, code: deleted.discountCode, usageCount: { $gt: 0 } };
    await DiscountCode.updateOne(q, { $inc: { usageCount: -1 } })
      .catch((e) => console.error('[discount giveback]', e.message));
  }
  // Reverse the renewal only if expiry is still exactly what this payment set.
  let expiryRestored = false;
  if (deleted.renewed && deleted.newSubscriptionEnd && deleted.previousSubscriptionEnd !== undefined) {
    const r = await Student.updateOne(
      { _id: deleted.student, tenantId: req.tenantId, subscriptionEnd: deleted.newSubscriptionEnd },
      { $set: { subscriptionEnd: deleted.previousSubscriptionEnd } }
    );
    expiryRestored = Boolean(r.modifiedCount);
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

  res.json({ message: 'Payment deleted', expiryRestored, warning: deleted.renewed && !expiryRestored ? 'Membership expiry was not changed (it no longer matches this payment) — check the member profile' : undefined });
});
