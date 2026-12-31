import Subject from '../models/Subject.js';
import ClassPlan from '../models/ClassPlan.js';
import Student from '../models/Student.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { logAudit } from '../services/auditService.js';
import { optionalFiniteNumber } from '../utils/validate.js';

function validateSubjectFields(body) {
  const out = {};
  if (body.addOnFee !== undefined) {
    out.addOnFee = optionalFiniteNumber(body.addOnFee, 'Add-on fee', 0, { min: 0, max: 10000000 });
  }
  if (body.code !== undefined && body.code !== null &&
      (typeof body.code !== 'string' || body.code.length > 32)) {
    throw new ApiError(400, 'code must be text of 32 characters or less');
  }
  if (body.active !== undefined && typeof body.active !== 'boolean') {
    throw new ApiError(400, 'active must be true or false');
  }
  return out;
}

/** Sort by class order (Nursery → Class 12), then subject name. */
function byClassThenName(a, b) {
  const ao = a.classPlan?.order ?? 999;
  const bo = b.classPlan?.order ?? 999;
  if (ao !== bo) return ao - bo;
  return String(a.name).localeCompare(String(b.name));
}

// GET /api/subjects  (optional ?classPlan=<id>&active=true)
export const listSubjects = asyncHandler(async (req, res) => {
  const filter = { tenantId: req.tenantId };
  if (req.query.classPlan) filter.classPlan = req.query.classPlan;
  if (req.query.active !== undefined) filter.active = req.query.active === 'true';

  const subjects = await Subject.find(filter)
    .populate('classPlan', 'name order')
    .lean();
  subjects.sort(byClassThenName);
  res.json(subjects);
});

// POST /api/subjects
export const createSubject = asyncHandler(async (req, res) => {
  const { name, code, classPlan, active } = req.body || {};
  const { addOnFee } = validateSubjectFields(req.body || {});
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) {
    throw new ApiError(400, 'Subject name is required (80 characters or less)');
  }
  if (!classPlan) throw new ApiError(400, 'Please choose the class this subject belongs to');

  const cls = await ClassPlan.findOne({ _id: classPlan, tenantId: req.tenantId });
  if (!cls) throw new ApiError(400, 'A valid class is required');

  const exists = await Subject.findOne({ tenantId: req.tenantId, classPlan, name: name.trim() });
  if (exists) throw new ApiError(409, `“${name.trim()}” already exists for ${cls.name}`);

  const created = await Subject.create({
    tenantId: req.tenantId,
    name: name.trim(),
    code,
    classPlan,
    addOnFee: addOnFee ?? 0,
    active: active ?? true,
  });

  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'plan.addon.create', entityType: 'Subject',
    entityId: created._id,
    description: `Created add-on "${created.name}" (₹${created.addOnFee}/month)`,
    changes: { name: created.name, addOnFee: created.addOnFee }, ip: req.ip,
  });
  const populated = await Subject.findById(created._id)
    .populate('classPlan', 'name order')
    .lean();
  res.status(201).json(populated);
});

// PUT /api/subjects/:id
export const updateSubject = asyncHandler(async (req, res) => {
  if (req.body.classPlan) {
    const cls = await ClassPlan.findOne({ _id: req.body.classPlan, tenantId: req.tenantId });
    if (!cls) throw new ApiError(400, 'A valid class is required');
  }

  if (req.body.name !== undefined &&
      (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.trim().length > 80)) {
    throw new ApiError(400, 'Subject name is required (80 characters or less)');
  }
  const validated = validateSubjectFields(req.body || {});
  const patch = {
    ...(req.body.name !== undefined && { name: req.body.name.trim() }),
    ...(req.body.code !== undefined && { code: req.body.code }),
    ...(req.body.classPlan !== undefined && { classPlan: req.body.classPlan }),
    ...validated,
    ...(req.body.active !== undefined && { active: req.body.active }),
  };

  const updated = await Subject.findOneAndUpdate(
    { _id: req.params.id, tenantId: req.tenantId },
    patch,
    { new: true, runValidators: true }
  )
    .populate('classPlan', 'name order')
    .lean();
  if (!updated) throw new ApiError(404, 'Subject not found');
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'plan.addon.update', entityType: 'Subject',
    entityId: updated._id,
    description: `Updated add-on "${updated.name}" (₹${updated.addOnFee}/month)`,
    changes: patch, ip: req.ip,
  });
  res.json(updated);
});

// DELETE /api/subjects/:id
export const deleteSubject = asyncHandler(async (req, res) => {
  const inUse = await Student.countDocuments({
    tenantId: req.tenantId,
    subjects: req.params.id,
  });
  if (inUse > 0) {
    throw new ApiError(
      409,
      `Cannot delete: ${inUse} student(s) are enrolled in this subject`
    );
  }
  const deleted = await Subject.findOneAndDelete({
    _id: req.params.id,
    tenantId: req.tenantId,
  });
  if (!deleted) throw new ApiError(404, 'Subject not found');
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'plan.addon.delete', entityType: 'Subject',
    entityId: deleted._id, description: `Deleted add-on "${deleted.name}"`, ip: req.ip,
  });
  res.json({ message: 'Subject deleted' });
});
