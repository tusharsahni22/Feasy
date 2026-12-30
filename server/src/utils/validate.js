import { ApiError } from './ApiError.js';

/** Shared input-validation helpers: bad input is a 400, never a 500. */

/** Clamp a ?limit= style param into [min, max]; non-numeric -> fallback. */
export function clampLimit(value, fallback = 100, max = 500, min = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/** Clamp an offset/page param to a non-negative integer. */
export function clampOffset(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

/**
 * Require a finite number in [min, max]. Accepts numeric strings (form
 * posts) but rejects '', null, booleans, NaN and Infinity.
 */
export function requireFiniteNumber(value, field, { min = -Infinity, max = Infinity } = {}) {
  if (value === undefined || value === null || value === '' || typeof value === 'boolean') {
    throw new ApiError(400, `${field} is required and must be a number`);
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw new ApiError(400, `${field} must be a valid number`);
  if (n < min) throw new ApiError(400, `${field} must be at least ${min}`);
  if (n > max) throw new ApiError(400, `${field} must be at most ${max}`);
  return n;
}

/** Optional finite number: undefined/'' -> fallback, otherwise validated. */
export function optionalFiniteNumber(value, field, fallback, opts = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  return requireFiniteNumber(value, field, opts);
}

/** Require a valid Date from a string/number/Date input. */
export function requireValidDate(value, field) {
  const d = value instanceof Date ? value : new Date(value);
  if (value === undefined || value === null || value === '' || Number.isNaN(d.getTime())) {
    throw new ApiError(400, `Invalid ${field}`);
  }
  return d;
}

/** Require a trimmed string within length bounds. */
export function requireString(value, field, { min = 1, max = 500 } = {}) {
  if (typeof value !== 'string' || value.trim().length < min) {
    throw new ApiError(400, `${field} is required`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) throw new ApiError(400, `${field} must be ${max} characters or less`);
  return trimmed;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
