import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import Student from '../models/Student.js';
import Tenant from '../models/Tenant.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const MEMBER_COOKIE = 'feasy_member_device';

export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** Protect member routes: member JWT (type:'member') only; studentId from token. */
export const requireMember = asyncHandler(async (req, res, next) => {
  const h = req.headers.authorization;
  if (!h || !h.startsWith('Bearer ')) throw new ApiError(401, 'Member login required');
  let decoded;
  try {
    decoded = jwt.verify(h.split(' ')[1], env.jwtSecret);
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
  const tenant = await Tenant.findById(student.tenantId);
  if (!tenant || tenant.status !== 'active') throw new ApiError(403, 'Workspace inactive');
  req.member = student;
  req.tenant = tenant;
  req.tenantId = tenant._id;
  next();
});
