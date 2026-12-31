import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import DiscountCode from '../models/DiscountCode.js';
import { recordAudit, logAudit } from '../services/auditService.js';
import { requireFiniteNumber, optionalFiniteNumber, requireValidDate } from '../utils/validate.js';
import { computeDiscountAmount } from './paymentController.js';

/**
 * Effective state for display: an expired/exhausted code must never show
 * as "Live" just because isActive is still true.
 */
export function discountView(d) {
  const obj = typeof d.toObject === 'function' ? d.toObject() : { ...d };
  const expired = Boolean(obj.validTill && new Date(obj.validTill) < new Date());
  const exhausted = obj.usageLimit > 0 && obj.usageCount >= obj.usageLimit;
  obj.isExpired = expired;
  obj.isExhausted = exhausted;
  obj.effectiveStatus = !obj.isActive ? 'inactive' : expired ? 'expired' : exhausted ? 'exhausted' : 'live';
  obj.isLive = obj.effectiveStatus === 'live';
  return obj;
}

/**
 * List all discount codes for the current tenant.
 * GET /api/discounts
 */
export const getDiscounts = asyncHandler(async (req, res) => {
  const tenantId = req.tenantId;
  const discounts = await DiscountCode.find({ tenantId }).sort({ createdAt: -1 }).lean();
  res.json(discounts.map(discountView));
});

/**
 * Create a new discount code.
 * POST /api/discounts
 */
export const createDiscount = asyncHandler(async (req, res) => {
  const { code, description, discountType, value, minOrderAmount, maxDiscountAmount, validTill, usageLimit } = req.body;
  const tenantId = req.tenantId;

  if (typeof code !== 'string' || !code.trim() || value === undefined) {
    throw new ApiError(400, 'Discount code and value are required');
  }
  const cleanCode = code.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(cleanCode)) {
    throw new ApiError(400, 'Discount code must be 2-32 letters, numbers, - or _');
  }
  const type = discountType || 'flat';
  if (!['percentage', 'flat'].includes(type)) {
    throw new ApiError(400, "discountType must be 'percentage' or 'flat'");
  }
  const cleanValue = requireFiniteNumber(value, 'Discount value', { min: 0, max: 10000000 });
  if (cleanValue <= 0) throw new ApiError(400, 'Discount value must be greater than 0');
  if (type === 'percentage' && cleanValue > 100) {
    throw new ApiError(400, 'Percentage discount cannot exceed 100');
  }
  const cleanMin = optionalFiniteNumber(minOrderAmount, 'minOrderAmount', 0, { min: 0 });
  const cleanMax = optionalFiniteNumber(maxDiscountAmount, 'maxDiscountAmount', 0, { min: 0 });
  const cleanLimit = optionalFiniteNumber(usageLimit, 'usageLimit', 0, { min: 0, max: 1000000 });
  if (!Number.isInteger(cleanLimit)) throw new ApiError(400, 'usageLimit must be a whole number');
  const cleanValidTill = validTill ? requireValidDate(validTill, 'validTill date') : undefined;
  if (description !== undefined && (typeof description !== 'string' || description.length > 200)) {
    throw new ApiError(400, 'description must be text of 200 characters or less');
  }

  const existing = await DiscountCode.findOne({ tenantId, code: cleanCode });
  if (existing) {
    throw new ApiError(409, 'Discount code already exists in your workspace');
  }

  const discount = await DiscountCode.create({
    tenantId,
    code: cleanCode,
    description: description?.trim() || '',
    discountType: type,
    value: cleanValue,
    minOrderAmount: cleanMin,
    maxDiscountAmount: cleanMax,
    validTill: cleanValidTill,
    usageLimit: cleanLimit,
    isActive: true,
  });

  await recordAudit({
    tenantId,
    userId: req.user?._id,
    action: 'discount_created',
    entity: 'DiscountCode',
    entityId: discount._id,
    details: { code: discount.code, value: discount.value, discountType: discount.discountType },
    ipAddress: req.ip,
  });

  res.status(201).json(discountView(discount));
});

/**
 * Validate discount code for an amount.
 * POST /api/discounts/validate
 */
export const validateDiscount = asyncHandler(async (req, res) => {
  const { code, amount } = req.body || {};
  const tenantId = req.tenantId;

  if (typeof code !== 'string' || !code.trim()) {
    throw new ApiError(400, 'Discount code is required');
  }
  const billAmount = requireFiniteNumber(amount, 'Amount', { min: 0, max: 10000000 });

  const discount = await DiscountCode.findOne({
    tenantId,
    code: code.trim().toUpperCase(),
  });
  if (!discount) {
    throw new ApiError(404, 'Invalid discount code');
  }
  // Same server-side pricing/verification used at payment time.
  const discountAmount = computeDiscountAmount(discount, billAmount);
  res.json({
    valid: true,
    code: discount.code,
    discountType: discount.discountType,
    value: discount.value,
    discountAmount,
    originalAmount: billAmount,
    finalAmount: Math.max(0, billAmount - discountAmount),
  });
});

/**
 * Toggle discount active status.
 * PATCH /api/discounts/:id/toggle
 */
export const toggleDiscount = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const tenantId = req.tenantId;

  const discount = await DiscountCode.findOne({ _id: id, tenantId });
  if (!discount) {
    throw new ApiError(404, 'Discount code not found');
  }

  discount.isActive = !discount.isActive;
  await discount.save();
  await logAudit({
    tenantId, user: req.user, action: 'discount.toggle', entityType: 'DiscountCode',
    entityId: discount._id,
    description: `${discount.isActive ? 'Activated' : 'Deactivated'} discount code "${discount.code}"`,
    changes: { code: discount.code, isActive: discount.isActive },
    ip: req.ip,
  });
  res.json(discountView(discount));
});

