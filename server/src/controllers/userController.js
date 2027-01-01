import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { logAudit } from '../services/auditService.js';
import { EMAIL_RE } from '../utils/validate.js';
import { effectiveLimits, getPlan } from '../config/plans.js';

const TEAM_ROLES = ['admin', 'accountant', 'staff', 'readonly'];

function userView(u) {
  return {
    id: u._id, _id: u._id, name: u.name, email: u.email, phone: u.phone,
    role: u.role, status: u.status, createdAt: u.createdAt, updatedAt: u.updatedAt,
    gateId: u.gateId || '', gateEnabled: Boolean(u.gateEnabled), gatePinSet: Boolean(u.gatePinHash),
  };
}

// GET /api/users (List staff/team members of this workspace)
export const listTeamMembers = asyncHandler(async (req, res) => {
  const users = await User.find({ tenantId: req.tenantId })
    .select('-passwordHash -gatePinHash')
    .sort({ createdAt: 1 })
    .lean();
  res.json(users.map((u) => ({ ...u, gatePinSet: Boolean(u.gatePinHash), gatePinHash: undefined })));
});

// POST /api/users (Add/invite a staff/admin member to current workspace)
export const addTeamMember = asyncHandler(async (req, res) => {
  // Only owners or workspace admins can add team members
  if (req.user.role !== 'owner' && req.user.role !== 'admin' && !req.user.isSuperAdmin) {
    throw new ApiError(403, 'Only owners and admins can add team members');
  }

  const { name, email, password, role, phone } = req.body || {};

  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
    throw new ApiError(400, 'Full name is required (120 characters or less)');
  }
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
    throw new ApiError(400, 'A valid email address is required');
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new ApiError(400, 'Password must be between 8 and 128 characters');
  }
  if (role !== undefined && !TEAM_ROLES.includes(role)) {
    throw new ApiError(400, `role must be one of: ${TEAM_ROLES.join(', ')}`);
  }
  if (phone !== undefined && phone !== '' && (typeof phone !== 'string' || phone.trim().length > 20)) {
    throw new ApiError(400, 'Phone must be text of 20 characters or less');
  }

  // Plan staff cap (tenant limit override wins over plan limit).
  const { maxStaff } = effectiveLimits(req.tenant);
  if (maxStaff !== null) {
    const staffCount = await User.countDocuments({ tenantId: req.tenantId });
    if (staffCount >= maxStaff) {
      throw new ApiError(
        403,
        `Plan limit reached: this workspace allows ${maxStaff} staff on the ${getPlan(req.tenant?.plan).name} plan. Upgrade the plan to add more staff.`
      );
    }
  }

  const normalizedEmail = email.toLowerCase().trim();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const assignedRole = role || 'staff';

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);

  const newUser = await User.create({
    tenantId: req.tenantId,
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    phone: phone ? phone.trim() : '',
    role: assignedRole,
    status: 'active',
  });

  await logAudit({
    tenantId: req.tenantId,
    user: req.user,
    action: 'user.create',
    entityType: 'User',
    entityId: newUser._id,
    description: `Added new team member ${newUser.name} (${newUser.email}) with role: ${assignedRole}`,
    changes: { role: assignedRole, email: newUser.email },
  });

  res.status(201).json({
    id: newUser._id,
    _id: newUser._id,
    name: newUser.name,
    email: newUser.email,
    phone: newUser.phone,
    role: newUser.role,
    status: newUser.status,
    createdAt: newUser.createdAt,
  });
});

// PUT /api/users/:id (Update role or status of a team member)
export const updateTeamMember = asyncHandler(async (req, res) => {
  if (req.user.role !== 'owner' && req.user.role !== 'admin' && !req.user.isSuperAdmin) {
    throw new ApiError(403, 'Permission denied');
  }

  const target = await User.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!target) throw new ApiError(404, 'User not found in this workspace');

  // Do not allow non-owners to modify the owner's role
  if (target.role === 'owner' && req.user.role !== 'owner' && !req.user.isSuperAdmin) {
    throw new ApiError(403, 'Cannot modify workspace owner');
  }

  const { role, status, name, phone, password } = req.body || {};
  const before = { role: target.role, status: target.status, name: target.name };

  if (role !== undefined && !TEAM_ROLES.includes(role)) {
    throw new ApiError(400, `role must be one of: ${TEAM_ROLES.join(', ')}`);
  }
  if (status !== undefined && !['active', 'inactive'].includes(status)) {
    throw new ApiError(400, "status must be 'active' or 'inactive'");
  }
  if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 120)) {
    throw new ApiError(400, 'Name must be text of 120 characters or less');
  }
  if (phone !== undefined && (typeof phone !== 'string' || phone.trim().length > 20)) {
    throw new ApiError(400, 'Phone must be text of 20 characters or less');
  }
  if (password !== undefined &&
      (typeof password !== 'string' || password.length < 8 || password.length > 128)) {
    throw new ApiError(400, 'Password must be between 8 and 128 characters');
  }
  if (status === 'inactive' && String(target._id) === String(req.user._id)) {
    throw new ApiError(400, 'You cannot deactivate your own account');
  }

  if (role && target.role !== 'owner') target.role = role;
  if (status && target.role !== 'owner') target.status = status;
  if (name) target.name = name.trim();
  if (phone !== undefined) target.phone = phone.trim();

  if (password) {
    const salt = await bcrypt.genSalt(10);
    target.passwordHash = await bcrypt.hash(password, salt);
    // Revoke the member's outstanding JWTs.
    target.tokenVersion = (target.tokenVersion || 0) + 1;
  }

  await target.save();

  await logAudit({
    tenantId: req.tenantId,
    user: req.user,
    action: 'user.update',
    entityType: 'User',
    entityId: target._id,
    description: `Updated team member profile for ${target.name}`,
    changes: { before, after: { role: target.role, status: target.status, name: target.name } },
  });

  res.json({
    id: target._id,
    _id: target._id,
    name: target.name,
    email: target.email,
    phone: target.phone,
    role: target.role,
    status: target.status,
    updatedAt: target.updatedAt,
  });
});

// DELETE /api/users/:id (Remove team member from workspace)
export const deleteTeamMember = asyncHandler(async (req, res) => {
  if (req.user.role !== 'owner' && !req.user.isSuperAdmin) {
    throw new ApiError(403, 'Only workspace owner can remove team members');
  }

  const target = await User.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!target) throw new ApiError(404, 'User not found');
  if (target.role === 'owner') throw new ApiError(400, 'Cannot delete workspace owner');

  await User.findByIdAndDelete(target._id);

  await logAudit({
    tenantId: req.tenantId,
    user: req.user,
    action: 'user.delete',
    entityType: 'User',
    entityId: target._id,
    description: `Removed team member ${target.name} (${target.email})`,
  });

  res.json({ message: 'User removed from workspace' });
});


async function loadTeamTarget(req) {
  if (req.user.role !== 'owner' && req.user.role !== 'admin' && !req.user.isSuperAdmin) {
    throw new ApiError(403, 'Permission denied');
  }
  const target = await User.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!target) throw new ApiError(404, 'User not found in this workspace');
  if (target.role === 'owner' && req.user.role !== 'owner' && !req.user.isSuperAdmin) {
    throw new ApiError(403, 'Cannot modify workspace owner');
  }
  return target;
}

// POST /api/users/:id/deactivate — status inactive + JWTs revoked.
export const deactivateTeamMember = asyncHandler(async (req, res) => {
  const target = await loadTeamTarget(req);
  if (target.role === 'owner') throw new ApiError(400, 'Cannot deactivate workspace owner');
  if (String(target._id) === String(req.user._id)) {
    throw new ApiError(400, 'You cannot deactivate your own account');
  }
  target.status = 'inactive';
  target.tokenVersion = (target.tokenVersion || 0) + 1;
  await target.save();
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'user.deactivate', entityType: 'User',
    entityId: target._id, description: `Deactivated team member ${target.name} (${target.email})`,
    ip: req.ip,
  });
  res.json(userView(target));
});

// POST /api/users/:id/activate
export const activateTeamMember = asyncHandler(async (req, res) => {
  const target = await loadTeamTarget(req);
  target.status = 'active';
  await target.save();
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'user.activate', entityType: 'User',
    entityId: target._id, description: `Reactivated team member ${target.name} (${target.email})`,
    ip: req.ip,
  });
  res.json(userView(target));
});

// POST /api/users/:id/reset-password {password} — revokes their JWTs.
export const resetTeamMemberPassword = asyncHandler(async (req, res) => {
  const target = await loadTeamTarget(req);
  const { password } = req.body || {};
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new ApiError(400, 'Password must be between 8 and 128 characters');
  }
  target.passwordHash = await bcrypt.hash(password, await bcrypt.genSalt(10));
  target.tokenVersion = (target.tokenVersion || 0) + 1;
  await target.save();
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: 'user.password.reset', entityType: 'User',
    entityId: target._id,
    description: `Reset password for team member ${target.name} (${target.email}); sessions revoked`,
    ip: req.ip,
  });
  res.json({ ok: true, message: 'Password reset. Their existing sessions were signed out.' });
});
