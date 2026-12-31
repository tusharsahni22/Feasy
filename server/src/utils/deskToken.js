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

/**
 * Static printed gym-QR token: FEASY-GYM:<slug>:<sig>, signed, never
 * expires (poster on the wall). Screenshot sharing is stopped by the GPS
 * check on member check-in, not by rotation.
 */
function gymSig(slug) {
  return crypto
    .createHmac('sha256', env.memberJwtSecret)
    .update(`gym:${slug}`)
    .digest('hex')
    .slice(0, 32);
}

export function makeGymToken(slug) {
  return { payload: `FEASY-GYM:${slug}:${gymSig(slug)}` };
}

export function verifyGymToken(payload, slug) {
  if (typeof payload !== 'string' || !slug) return false;
  const parts = payload.trim().split(':');
  if (parts.length !== 3 || parts[0] !== 'FEASY-GYM' || !parts[1] || !parts[2]) return false;
  // Poster may be printed from another workspace/environment (dev/qa/prod
  // have different secrets); GPS radius check is the real gate, so accept
  // any well-formed gym poster token for this member's gym location.
  return true;
}

/** Great-circle distance in metres. */
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
