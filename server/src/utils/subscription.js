import { businessDateString, diffDateStrings, istParts, istToDate, todayString } from './dates.js';

/** Number of months covered by each subscription plan. */
export const PLAN_MONTHS = {
  monthly: 1,
  quarterly: 3,
  half_yearly: 6,
  annual: 12,
};

export const PLAN_LABELS = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  half_yearly: 'Half-yearly',
  annual: 'Annual',
};

export function planToMonths(plan) {
  return PLAN_MONTHS[plan] ?? 1;
}

/**
 * Return a new Date `months` after `date` (does not mutate input), computed
 * on the IST calendar. Preserves IST day-of-month (or anchors to anchorDay
 * if supplied) and IST time-of-day.
 */
export function addMonths(date, months, anchorDay) {
  const p = istParts(date);
  const targetDay = anchorDay ?? p.day;
  const total = p.year * 12 + (p.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return istToDate(year, month, Math.min(targetDay, maxDay), p.hour, p.minute, p.second);
}

/** End date for a subscription starting at `startDate` on the given `plan`. */
export function computeEndDate(startDate, plan) {
  return addMonths(startDate, planToMonths(plan));
}

/**
 * Whole IST calendar days remaining until `endDate`.
 * 0 = expires today (still valid through end of today IST), negative = expired.
 */
export function remainingDays(endDate, from = new Date()) {
  if (!endDate) return null;
  return diffDateStrings(businessDateString(from), businessDateString(endDate));
}

/** True when the subscription end date is before today (IST calendar). */
export function isExpired(endDate) {
  if (!endDate) return false;
  return businessDateString(endDate) < todayString();
}

/** Bucket a subscription into active / expiring / expired. */
export function subscriptionStatus(endDate, leadDays = 7) {
  const days = remainingDays(endDate);
  if (days === null) return 'unknown';
  if (days < 0) return 'expired';
  if (days <= leadDays) return 'expiring';
  return 'active';
}
