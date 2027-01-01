import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Tenant from '../models/Tenant.js';
import StaffAttendance from '../models/StaffAttendance.js';
import DoorUnlockRequest from '../models/DoorUnlockRequest.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { logAudit } from '../services/auditService.js';
import { validPinFormat, isTrivialPin, dummyPinCompare } from '../utils/memberSecurity.js';
import { createFailLimiter } from '../utils/rateLimit.js';
import { todayString } from '../utils/dates.js';
import { hasFeature, isWorkspaceBlocked } from '../config/plans.js';

const gateLimiter = createFailLimiter({ maxFails: 5, baseLockMs: 15 * 60 * 1000, maxLockMs: 2 * 60 * 60 * 1000 });

export async function ensureGateId(user) {
  if (user.gateId) return user.gateId;
  for (let i = 0; i < 10; i += 1) {
    const gateId = `STF-${crypto.randomInt(100000, 999999)}`;
    try {
      const upd = await User.findOneAndUpdate(
        { _id: user._id, $or: [{ gateId: '' }, { gateId: null }, { gateId: { $exists: false } }] },
        { $set: { gateId } }, { new: true }
      );
      if (upd) { user.gateId = gateId; return gateId; }
      const fresh = await User.findById(user._id).select('gateId').lean();
      if (fresh?.gateId) { user.gateId = fresh.gateId; return fresh.gateId; }
    } catch (e) { if (e.code !== 11000) throw e; }
  }
  throw new ApiError(500, 'Could not allocate a staff gate ID');
}

export function gateView(user, tenant) {
  return {
    gateId: user.gateId || '',
    gateEnabled: Boolean(user.gateEnabled),
    pinSet: Boolean(user.gatePinHash),
    qrPayload: user.gateId && tenant ? `FEASY-STAFF:${tenant.slug}:${user.gateId}` : '',
  };
}

async function setGatePin(req, target, pin, { enable = true } = {}) {
  if (!validPinFormat(pin)) throw new ApiError(400, 'Gate PIN must be 4 digits');
  if (isTrivialPin(pin)) throw new ApiError(400, 'That PIN is too easy to guess. Choose a different 4-digit PIN.');
  await ensureGateId(target);
  target.gatePinHash = await bcrypt.hash(String(pin), 10);
  target.gatePinSetAt = new Date();
  if (enable) target.gateEnabled = true;
  await target.save();
  await logAudit({
    tenantId: target.tenantId, user: req.user, action: 'staff.gate_pin.set',
    entityType: 'User', entityId: target._id,
    description: `Gate PIN set for staff ${target.name} (${target.gateId})`, ip: req.ip,
  });
}

// GET /api/users/me/gate-pass — own gate ID/QR + today's staff attendance
export const myGatePass = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  await ensureGateId(user);
  const today = await StaffAttendance.findOne({ tenantId: req.tenantId, userId: user._id, date: todayString() }).lean();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ...gateView(user, req.tenant),
    name: user.name, role: user.role,
    doorUnlockFeature: hasFeature(req.tenant, 'doorUnlock'),
    bridge: 'offline',
    today: today ? { checkIn: today.checkIn, checkOut: today.checkOut, inside: Boolean(today.checkIn && !today.checkOut) } : null,
  });
});

// POST /api/users/me/gate-pin {pin} — self-service after staff login
export const setMyGatePin = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  await setGatePin(req, user, req.body?.pin);
  res.json({ ok: true, ...gateView(user, req.tenant) });
});

// POST /api/users/:id/gate-pin {pin} — owner/admin (super via super routes)
export const setStaffGatePin = asyncHandler(async (req, res) => {
  const target = await User.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!target) throw new ApiError(404, 'Staff not found in this workspace');
  if (target.isSuperAdmin) throw new ApiError(403, 'Super admin gate PIN cannot be set here');
  await setGatePin(req, target, req.body?.pin);
  res.json({ ok: true, ...gateView(target, req.tenant) });
});

// POST /api/users/:id/gate-toggle {enabled}
export const toggleStaffGate = asyncHandler(async (req, res) => {
  const target = await User.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!target) throw new ApiError(404, 'Staff not found in this workspace');
  if (target.isSuperAdmin) throw new ApiError(403, 'Super admin gate cannot be toggled here');
  await ensureGateId(target);
  target.gateEnabled = Boolean(req.body?.enabled);
  if (!target.gateEnabled) target.gatePinHash = ''; // revoke PIN on disable
  await target.save();
  await logAudit({
    tenantId: req.tenantId, user: req.user, action: target.gateEnabled ? 'staff.gate.enable' : 'staff.gate.disable',
    entityType: 'User', entityId: target._id,
    description: `Gate access ${target.gateEnabled ? 'enabled' : 'disabled/revoked'} for staff ${target.name} (${target.gateId})`, ip: req.ip,
  });
  res.json({ ok: true, ...gateView(target, req.tenant) });
});

async function toggleStaffAttendance(tenant, user, method) {
  const date = todayString();
  const now = new Date();
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const existing = await StaffAttendance.findOne({ tenantId: tenant._id, userId: user._id, date });
    if (!existing) {
      try {
        const created = await StaffAttendance.create({ tenantId: tenant._id, userId: user._id, date, checkIn: now, method });
        return { action: 'in', row: created };
      } catch (e) { if (e.code === 11000) continue; throw e; }
    }
    if (existing.checkIn && !existing.checkOut) {
      if ((now - new Date(existing.checkIn)) / 1000 < 60) return { action: 'already', row: existing };
      const updated = await StaffAttendance.findOneAndUpdate(
        { _id: existing._id, checkIn: existing.checkIn, $or: [{ checkOut: null }, { checkOut: { $exists: false } }] },
        { $set: { checkOut: now }, $inc: { durationMinutes: Math.floor((now - new Date(existing.checkIn)) / 60000) } },
        { new: true }
      );
      if (updated) return { action: 'out', row: updated };
      continue;
    }
    const updated = await StaffAttendance.findOneAndUpdate(
      { _id: existing._id, checkOut: existing.checkOut },
      { $set: { checkIn: now, method }, $unset: { checkOut: '' } }, { new: true }
    );
    if (updated) return { action: 'in', row: updated };
  }
  throw new ApiError(409, 'Gate check-in conflict. Please try again.');
}

async function queueUnlock(req, tenant, user, action) {
  if (!hasFeature(tenant, 'doorUnlock')) {
    return { status: 'feature_locked', message: 'Door unlock is not included in this workspace plan. Attendance recorded.' };
  }
  const reqDoc = await DoorUnlockRequest.create({
    tenantId: tenant._id, actorType: 'staff', actorId: user._id, actorName: user.name,
    action, status: 'bridge_offline', expiresAt: new Date(Date.now() + 60 * 1000),
  });
  return {
    status: 'bridge_offline', requestId: reqDoc._id,
    message: 'Attendance recorded. Door bridge is not connected yet — use the exit button / manual entry.',
  };
}

// POST /api/gate/staff-checkin {slug, gateId, pin} — gate terminal / QR+PIN.
// Attendance is separate from members; unlock queues only after staff
// auth + active + gate enabled (+ doorUnlock feature for the queue).
export const staffGateCheckIn = asyncHandler(async (req, res) => {
  const { slug, gateId, pin } = req.body || {};
  if (!validPinFormat(pin)) throw new ApiError(400, 'PIN must be 4 digits');
  if (typeof gateId !== 'string' || !gateId.trim()) throw new ApiError(400, 'Staff gate ID is required');
  const tenant = await Tenant.findOne({ slug: String(slug || '').toLowerCase().trim() });
  if (!tenant || isWorkspaceBlocked(tenant)) throw new ApiError(404, 'Workspace not found');
  const key = `gate:${tenant._id}:${gateId.trim().toUpperCase()}`;
  gateLimiter.check(key);
  const user = await User.findOne({ tenantId: tenant._id, gateId: gateId.trim().toUpperCase() });
  if (!user || !user.gatePinHash) {
    await dummyPinCompare(pin); gateLimiter.recordFail(key);
    throw new ApiError(401, 'Invalid staff gate ID or PIN');
  }
  if (!(await bcrypt.compare(String(pin), user.gatePinHash))) {
    gateLimiter.recordFail(key);
    throw new ApiError(401, 'Invalid staff gate ID or PIN');
  }
  gateLimiter.clear(key);
  if (user.status !== 'active' || !user.gateEnabled) throw new ApiError(403, 'Gate access is disabled for this staff member. See the owner.');
  const { action, row } = await toggleStaffAttendance(tenant, user, 'gate_pin');
  const unlock = action === 'already' ? { status: 'already_inside' } : await queueUnlock(req, tenant, user, action === 'out' ? 'exit' : 'entry');
  await logAudit({
    tenantId: tenant._id, user, action: `staff.gate.${action}`, entityType: 'User', entityId: user._id,
    description: `Staff ${user.name} (${user.gateId}) gate ${action}; unlock ${unlock.status}`, ip: req.ip,
  });
  res.json({ ok: true, action, name: user.name, gateId: user.gateId, checkIn: row.checkIn, checkOut: row.checkOut, unlock });
});

// POST /api/users/me/gate-unlock — from admin app My Gate Pass (logged-in staff).
// Toggles staff attendance (entry/exit) and queues unlock like the gate terminal.
export const myGateUnlock = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (user.status !== 'active') throw new ApiError(403, 'Account is inactive');
  if (!user.gateEnabled || !user.gatePinHash) throw new ApiError(403, 'Set your gate PIN first (My Gate Pass)');
  const { action, row } = await toggleStaffAttendance(req.tenant, user, 'app');
  const unlock = action === 'already' ? { status: 'already_inside' } : await queueUnlock(req, req.tenant, user, action === 'out' ? 'exit' : 'entry');
  await logAudit({
    tenantId: req.tenantId, user, action: `staff.gate.${action}`, entityType: 'User', entityId: user._id,
    description: `Staff ${user.name} (${user.gateId}) app gate ${action}; unlock ${unlock.status}`, ip: req.ip,
  });
  res.json({ ok: true, action, checkIn: row.checkIn, checkOut: row.checkOut, unlock });
});
