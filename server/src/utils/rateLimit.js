import { ApiError } from './ApiError.js';

/**
 * Small in-memory rate limiters with pruning (entries expire instead of
 * growing forever). Single-process only — fine for the current deployment;
 * move to Redis if the API is ever scaled horizontally.
 */

const PRUNE_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Failure limiter with exponential-backoff lockout.
 * After `maxFails` failures the key locks for baseLockMs, doubling on each
 * subsequent lockout (capped at maxLockMs). Success clears the entry.
 */
export function createFailLimiter({ maxFails = 5, baseLockMs = 15 * 60 * 1000, maxLockMs = 2 * 60 * 60 * 1000 } = {}) {
  const entries = new Map(); // key -> {fails, lockCount, lockedUntil, lastSeen}

  function prune(now = Date.now()) {
    for (const [key, e] of entries) {
      if (e.lockedUntil <= now && now - e.lastSeen > maxLockMs) entries.delete(key);
    }
  }
  const timer = setInterval(() => prune(), PRUNE_INTERVAL_MS);
  if (timer.unref) timer.unref();

  return {
    check(key, message = 'Too many attempts. Please try again in a few minutes.') {
      const e = entries.get(key);
      if (!e) return;
      if (e.lockedUntil > Date.now()) throw new ApiError(429, message);
      if (Date.now() - e.lastSeen > maxLockMs) entries.delete(key);
    },
    recordFail(key) {
      const now = Date.now();
      const e = entries.get(key) || { fails: 0, lockCount: 0, lockedUntil: 0, lastSeen: now };
      e.fails += 1;
      e.lastSeen = now;
      if (e.fails >= maxFails) {
        const lockMs = Math.min(baseLockMs * 2 ** e.lockCount, maxLockMs);
        e.lockedUntil = now + lockMs;
        e.lockCount += 1;
        e.fails = 0;
      }
      entries.set(key, e);
      if (entries.size > 10000) { prune(now); while (entries.size > 10000) entries.delete(entries.keys().next().value); }
    },
    clear(key) {
      entries.delete(key);
    },
    _size: () => entries.size,
    dispose: () => clearInterval(timer),
  };
}

/**
 * Fixed-window hit limiter (e.g. enquiry submissions per IP+mobile).
 * `hit(key)` throws 429 once `limit` hits occur within `windowMs`.
 */
export function createWindowLimiter({ limit = 5, windowMs = 60 * 60 * 1000 } = {}) {
  const entries = new Map(); // key -> {count, windowStart}

  function prune(now = Date.now()) {
    for (const [key, e] of entries) {
      if (now - e.windowStart >= windowMs) entries.delete(key);
    }
  }
  const timer = setInterval(() => prune(), PRUNE_INTERVAL_MS);
  if (timer.unref) timer.unref();

  return {
    hit(key, message = 'Too many requests. Please try again later.') {
      const now = Date.now();
      let e = entries.get(key);
      if (!e || now - e.windowStart >= windowMs) {
        e = { count: 0, windowStart: now };
      }
      e.count += 1;
      entries.set(key, e);
      if (entries.size > 10000) { prune(now); while (entries.size > 10000) entries.delete(entries.keys().next().value); }
      if (e.count > limit) throw new ApiError(429, message);
    },
    _size: () => entries.size,
    dispose: () => clearInterval(timer),
  };
}
