import crypto from 'node:crypto';
import { env } from '../config/env.js';

/**
 * Rotating desk-QR token. Staff display a QR encoding
 *   FEASY-DESK:<slug>:<token>
 * where token = HMAC-SHA256(memberSecret, 'desk:'+slug+':'+floor(epochSec/60))
 * hex, truncated to 32 chars. The token rotates every minute; verification
 * accepts the current and previous minute windows (scan/clock skew grace).
 */

const WINDOW_SEC = 60;

function tokenForWindow(slug, windowIndex) {
  return crypto
    .createHmac('sha256', env.memberJwtSecret)
    .update(`desk:${slug}:${windowIndex}`)
    .digest('hex')
    .slice(0, 32);
}

export function makeDeskToken(slug, nowMs = Date.now()) {
  const epochSec = Math.floor(nowMs / 1000);
  const windowIndex = Math.floor(epochSec / WINDOW_SEC);
  return {
    payload: `FEASY-DESK:${slug}:${tokenForWindow(slug, windowIndex)}`,
    expiresInSec: WINDOW_SEC - (epochSec % WINDOW_SEC),
  };
}

/** Verify a scanned desk payload for the given tenant slug. */
export function verifyDeskToken(payload, slug, nowMs = Date.now()) {
  if (typeof payload !== 'string' || !slug) return false;
  const parts = payload.trim().split(':');
  if (parts.length !== 3 || parts[0] !== 'FEASY-DESK') return false;
  if (parts[1] !== slug) return false;
  const presented = Buffer.from(parts[2]);
  const windowIndex = Math.floor(Math.floor(nowMs / 1000) / WINDOW_SEC);
  for (const w of [windowIndex, windowIndex - 1]) {
    const expected = Buffer.from(tokenForWindow(slug, w));
    if (presented.length === expected.length && crypto.timingSafeEqual(presented, expected)) {
      return true;
    }
  }
  return false;
}
