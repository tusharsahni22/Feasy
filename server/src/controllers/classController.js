import ClassPlan from '../models/ClassPlan.js';
import Student from '../models/Student.js';
import Subject from '../models/Subject.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { logAudit } from '../services/auditService.js';
import { requireFiniteNumber, optionalFiniteNumber, requireString } from '../utils/validate.js';

function validateClassFields(body, partial = false) {
  const out = {};
  if (!partial || body.name !== undefined) out.name = requireString(body.name, 'Name', { max: 80 });
  if (body.order !== undefined) {
    out.order = requireFiniteNumber(body.order, 'Order', { min: 0, max: 9999 });
    if (!Number.isInteger(out.order)) throw new ApiError(400, 'Order must be a whole number');
  } else if (!partial) out.order = 999;
  if (body.baseMonthlyFee !== undefined) {
    out.baseMonthlyFee = requireFiniteNumber(body.baseMonthlyFee, 'Base monthly fee', { min: 0, max: 10000000 });
  } else if (!partial) out.baseMonthlyFee = 0;
  return out;
}

// GET /api/classes
export const listClasses = asyncHandler(async (req, res) => {
  const classes = await ClassPlan.find({ tenantId: req.tenantId }).sort({ order: 1 }).lean();
  res.json(classes);
});

// POST /api/classes
export const createClass = asyncHandler(async (req, res) => {
  const fields = validateClassFields(req.body || {});
  const created = await ClassPlan.create({ tenantId: req.tenantId, ...fields });
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'plan.create', entityType: 'ClassPlan',
    entityId: created._id,
    description: `Created plan "${created.name}" (₹${created.baseMonthlyFee}/month)`,
    changes: fields, ip: req.ip,
  });
  res.status(201).json(created);
});

// PUT /api/classes/:id
export const updateClass = asyncHandler(async (req, res) => {
  const fields = validateClassFields(req.body || {}, true);
  const updated = await ClassPlan.findOneAndUpdate(
    { _id: req.params.id, tenantId: req.tenantId },
    fields,
    { new: true, runValidators: true }
  );
  if (!updated) throw new ApiError(404, 'Tier/Category not found');
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'plan.update', entityType: 'ClassPlan',
    entityId: updated._id,
    description: `Updated plan "${updated.name}" (₹${updated.baseMonthlyFee}/month)`,
    changes: fields, ip: req.ip,
  });
  res.json(updated);
});

// DELETE /api/classes/:id
export const deleteClass = asyncHandler(async (req, res) => {
  const inUse = await Student.countDocuments({ classPlan: req.params.id, tenantId: req.tenantId });
  if (inUse > 0) {
    throw new ApiError(
      409,
      `Cannot delete: ${inUse} member(s) are assigned to this category`
    );
  }
  const deleted = await ClassPlan.findOneAndDelete({ _id: req.params.id, tenantId: req.tenantId });
  if (!deleted) throw new ApiError(404, 'Category not found');
  await Subject.deleteMany({ classPlan: req.params.id, tenantId: req.tenantId });
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'plan.delete', entityType: 'ClassPlan',
    entityId: deleted._id, description: `Deleted plan "${deleted.name}" and its add-ons`,
    ip: req.ip,
  });
  res.json({ message: 'Category and its add-ons deleted' });
});
