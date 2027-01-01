/**
 * Business-date helpers. All calendar logic is in Asia/Kolkata (IST),
 * regardless of the host timezone (the dev host runs UTC, members are IST).
 * IST is a fixed UTC+05:30 offset with no DST, so conversions are exact.
 */

export const BUSINESS_TZ = 'Asia/Kolkata';
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');

/** IST wall-clock parts for an instant: {year, month(1-12), day, hour, minute, second, weekday(0=Sun)} */
export function istParts(date = new Date()) {
  const shifted = new Date(new Date(date).getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    weekday: shifted.getUTCDay(),
  };
}

/** Instant (Date) for an IST wall-clock time. */
export function istToDate(year, month, day, hour = 0, minute = 0, second = 0, ms = 0) {
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second, ms) - IST_OFFSET_MS);
}

/** 'YYYY-MM-DD' business (IST) date for an instant. */
export function businessDateString(date = new Date()) {
  const p = istParts(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Today's business (IST) date string. */
export function todayString() {
  return businessDateString(new Date());
}

/** 'YYYY-MM' business (IST) month key for an instant. */
export function monthKey(date = new Date()) {
  const p = istParts(date);
  return `${p.year}-${pad(p.month)}`;
}

/** Parse a 'YYYY-MM-DD' string into {year, month, day} or null if invalid. */
export function parseDateString(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

/**
 * Parse a payment/business date input. A date-only 'YYYY-MM-DD' means that
 * IST calendar day (stored at IST noon so IST date/month bucketing is exact
 * on any host); a full datetime keeps its instant. Returns
 * { date, dateString } or null when invalid.
 */
export function parseBusinessDateInput(value) {
  const str = typeof value === 'string' ? value.trim() : '';
  const parts = parseDateString(str);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str) && !parts) return null; // e.g. 2027-02-30
  if (parts) {
    return { date: istToDate(parts.year, parts.month, parts.day, 12), dateString: str };
  }
  const d = value instanceof Date ? value : new Date(value);
  if (value === undefined || value === null || value === '' || Number.isNaN(d.getTime())) return null;
  return { date: d, dateString: businessDateString(d) };
}

/** Start/end instants for one IST 'YYYY-MM-DD' day, or null when invalid. */
export function businessDayRange(dateStr) {
  const parts = parseDateString(dateStr);
  if (!parts) return null;
  const start = istToDate(parts.year, parts.month, parts.day);
  return { start, end: new Date(start.getTime() + 86400000 - 1) };
}

/** Add whole days to a 'YYYY-MM-DD' string, returning a new date string. */
export function addDaysToDateString(dateStr, days) {
  const p = parseDateString(dateStr);
  if (!p) return null;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Whole calendar days from dateStrA to dateStrB (B - A). */
export function diffDateStrings(a, b) {
  const pa = parseDateString(a);
  const pb = parseDateString(b);
  if (!pa || !pb) return null;
  return Math.round(
    (Date.UTC(pb.year, pb.month - 1, pb.day) - Date.UTC(pa.year, pa.month - 1, pa.day)) / 86400000
  );
}

/** Start of the IST month containing `date`, as an instant. */
export function startOfMonth(date = new Date()) {
  const p = istParts(date);
  return istToDate(p.year, p.month, 1);
}

/** End of the IST month containing `date`, as an instant. */
export function endOfMonth(date = new Date()) {
  const p = istParts(date);
  return new Date(istToDate(p.year, p.month + 1, 1).getTime() - 1);
}

/** Start of the IST year containing `date`, as an instant. */
export function startOfYear(date = new Date()) {
  const p = istParts(date);
  return istToDate(p.year, 1, 1);
}

/** End of the IST year containing `date`, as an instant. */
export function endOfYear(date = new Date()) {
  const p = istParts(date);
  return new Date(istToDate(p.year + 1, 1, 1).getTime() - 1);
}

/** Start/end instants for an IST 'YYYY-MM' month key. */
export function monthRange(key) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(key || ''));
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  return { start: istToDate(year, month, 1), end: new Date(istToDate(year, month + 1, 1).getTime() - 1) };
}

/** Shift a 'YYYY-MM' month key by whole months. */
export function addMonthsToKey(key, months) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(key || ''));
  if (!m) return null;
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) + months;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** Array describing the last `count` IST months (oldest first), for trend charts. */
export function lastMonths(count = 6, date = new Date()) {
  const out = [];
  const currentKey = monthKey(date);
  for (let i = count - 1; i >= 0; i -= 1) {
    const key = addMonthsToKey(currentKey, -i);
    const range = monthRange(key);
    const label = range.start.toLocaleString('en-US', { month: 'short', timeZone: BUSINESS_TZ });
    out.push({
      key,
      label,
      year: Number(key.slice(0, 4)),
      start: range.start,
      end: range.end,
    });
  }
  return out;
}
