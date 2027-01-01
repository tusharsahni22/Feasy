import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import Student from '../models/Student.js';
import Tenant from '../models/Tenant.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isWorkspaceBlocked } from '../config/plans.js';

export const MEMBER_COOKIE = 'feasy_member_device';

/** Parse cookies defensively — malformed values must never 500. */
export function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const name = part.slice(0, i).trim();
    const raw = part.slice(i + 1).trim();
    try {
      out[name] = decodeURIComponent(raw);
    } catch {
      out[name] = raw; // malformed %-encoding: keep raw, it simply won't match
    }
  }
  return out;
}

/**
 * Protect member routes: member JWT (type:'member', member secret) only;
 * studentId from token. Revocation: the JWT carries the member's
 * sessionVersion (sv) and device session id (sid); both are checked
 * server-side on every request, so logout (device removed), PIN change
 * (other devices removed) and staff PIN reset (version bump + devices
 * cleared) revoke outstanding JWTs immediately.
 */
export const requireMember = asyncHandler(async (req, res, next) => {
  const h = req.headers.authorization;
  if (!h || !h.startsWith('Bearer ')) throw new ApiError(401, 'Member login required');
  let decoded;
  try {
    decoded = jwt.verify(h.split(' ')[1], env.memberJwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new ApiError(401, 'Session expired. Please login again.');
  }
  if (decoded.type !== 'member' || !decoded.studentId) {
    throw new ApiError(401, 'Member login required');
  }
  const student = await Student.findById(decoded.studentId);
  if (!student || String(student.tenantId) !== String(decoded.tenantId)) {
    throw new ApiError(401, 'Member account not found');
  }
  if ((student.memberSessionVersion || 0) !== (decoded.sv || 0)) {
    throw new ApiError(401, 'Session expired. Please login again.');
  }
  const device = (student.memberDevices || []).find(
    (d) => String(d._id) === String(decoded.sid || '')
  );
  if (!device || device.expiresAt <= new Date()) {
    throw new ApiError(401, 'Session expired. Please login again.');
  }
  const tenant = await Tenant.findById(student.tenantId);
  if (!tenant || isWorkspaceBlocked(tenant)) {
    throw new ApiError(403, 'Workspace inactive');
  }
  res.setHeader('Cache-Control', 'no-store');
  req.member = student;
  req.memberDevice = device;
  req.tenant = tenant;
  req.tenantId = tenant._id;
  next();
});
