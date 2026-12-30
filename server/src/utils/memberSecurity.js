import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import Student from '../models/Student.js';
import { createFailLimiter } from './rateLimit.js';

/**
 * Shared member-identity + PIN security helpers used by member login,
 * PIN setup/change, staff PIN reset and public desk check-in, so every
 * entry point enforces the same rules and shares one account-level limiter.
 */

// One account-level limiter for all PIN entry points (login/setup/change/
// public check-in), keyed by member account when known so identifier
// variants (phone / +91 / barcode) cannot bypass it, and IP changes do not
// reset it. Entries are pruned; lockout backs off exponentially.
export const pinLimiter = createFailLimiter({ maxFails: 5, baseLockMs: 15 * 60 * 1000, maxLockMs: 2 * 60 * 60 * 1000 });

export function pinLimiterKey(tenant, student, identifier) {
  if (student) return `pin:${tenant?._id || tenant?.slug || ''}:${student._id}`;
  return `pin:${tenant?.slug || ''}:id:${normalizeIdentifier(identifier)}`;
}

export function esc(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function digits(s) {
  return String(s || '').replace(/\D/g, '');
}

/**
 * Normalise a login identifier for limiter keys / comparisons:
 * phone-like input collapses to the last 10 digits, anything else is
 * trimmed + upper-cased (member IDs are case-insensitive).
 */
export function normalizeIdentifier(identifier) {
  const id = String(identifier || '').trim();
  const d = digits(id);
  if (d.length >= 10 && /^[+\d][\d\s-]*$/.test(id)) return d.slice(-10);
  return id.toUpperCase();
}

/** Normalise an Indian mobile to 10 digits, or null if not a valid IN mobile. */
export function normalizeIndianMobile(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let d = digits(raw);
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/**
 * Find a member by exact barcode/member-ID (case-insensitive) or by
 * registered mobile (10-digit, allowing 0/+91/91 prefixes). Short-ID
 * (Mongo _id suffix) matching is deliberately NOT supported here — it
 * widens collisions; staff search still supports it.
 * Returns { student } or { student: null, ambiguous: true } when a mobile
 * matches multiple members (e.g. siblings sharing a parent phone) so callers
 * can fail generically instead of picking the wrong member.
 */
export async function findMemberByIdentifier(tenant, identifier, { selectPin = true } = {}) {
  const id = String(identifier || '').trim();
  if (!id || !tenant) return { student: null };
  const base = { tenantId: tenant._id };
  const select = selectPin ? '+memberPinHash' : '';

  const byBarcode = await Student.find({ ...base, barcode: new RegExp(`^${esc(id)}$`, 'i') })
    .select(select)
    .limit(2);
  if (byBarcode.length === 1) return { student: byBarcode[0] };
  if (byBarcode.length > 1) return { student: null, ambiguous: true };

  const mobile = normalizeIndianMobile(id) || (digits(id).length === 10 ? digits(id) : null);
  if (mobile) {
    const variants = [mobile, `+91${mobile}`, `91${mobile}`, `0${mobile}`];
    const byPhone = await Student.find({ ...base, parentPhone: { $in: variants } })
      .select(select)
      .limit(2);
    if (byPhone.length === 1) return { student: byPhone[0] };
    if (byPhone.length > 1) return { student: null, ambiguous: true };
  }
  return { student: null };
}

export function validPinFormat(pin) {
  return typeof pin === 'string' && /^\d{4}$/.test(pin);
}

const TRIVIAL_PINS = new Set([
  '1234', '4321', '0123', '3210', '1212', '2121', '1122', '2211',
  '1231', '1112', '1000', '2000', '6969', '2580', '0852',
]);

/** Trivially guessable PINs, blocked on setup/change/staff-set (not on login). */
export function isTrivialPin(pin) {
  const p = String(pin || '');
  if (!/^\d{4}$/.test(p)) return true;
  if (/^(\d)\1{3}$/.test(p)) return true; // 0000, 1111, ... 9999
  if (TRIVIAL_PINS.has(p)) return true;
  const d = p.split('').map(Number);
  const ascending = d.every((v, i) => i === 0 || v === d[i - 1] + 1);
  const descending = d.every((v, i) => i === 0 || v === d[i - 1] - 1);
  if (ascending || descending) return true; // 2345, 9876, ...
  if (p.slice(0, 2) === p.slice(2)) return true; // 1212, 3434, ...
  return false;
}

// Precomputed dummy hash so unknown-member / no-PIN paths spend the same
// bcrypt time as a real PIN comparison (timing-oracle mitigation).
const DUMMY_PIN_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10);

export async function dummyPinCompare(pin) {
  try {
    await bcrypt.compare(String(pin || '0000'), DUMMY_PIN_HASH);
  } catch {
    /* ignore */
  }
  return false;
}

export async function verifyMemberPin(student, pin) {
  if (!student?.memberPinHash) return dummyPinCompare(pin);
  return bcrypt.compare(String(pin), student.memberPinHash);
}
