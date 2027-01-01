import { CURRENCY_SYMBOLS } from './constants.js';

export function symbolFor(currency = 'INR') {
  return CURRENCY_SYMBOLS[currency] || `${currency} `;
}

/** Full money string, e.g. "₹1,23,400". */
export function money(amount, currency = 'INR') {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return (
    symbolFor(currency) +
    Number(amount || 0).toLocaleString(locale, { maximumFractionDigits: 0 })
  );
}

/** Compact money for tight spaces, e.g. "₹1.2L", "₹34k". */
export function moneyShort(amount, currency = 'INR') {
  const n = Number(amount || 0);
  const s = symbolFor(currency);
  if (currency === 'INR') {
    if (n >= 1e7) return `${s}${(n / 1e7).toFixed(2).replace(/\.?0+$/, '')}Cr`;
    if (n >= 1e5) return `${s}${(n / 1e5).toFixed(2).replace(/\.?0+$/, '')}L`;
    if (n >= 1e3) return `${s}${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
    return `${s}${n.toLocaleString('en-IN')}`;
  }
  if (n >= 1e6) return `${s}${(n / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (n >= 1e3) return `${s}${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
  return `${s}${n.toLocaleString('en-US')}`;
}

/* All business dates/times are IST (Asia/Kolkata), matching the server,
   regardless of the viewer's device timezone. */
export const IST = 'Asia/Kolkata';

export function formatDate(d, opts) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', {
    ...(opts || { day: '2-digit', month: 'short', year: 'numeric' }),
    timeZone: IST,
  });
}

export function formatTime(d, opts) {
  if (!d) return '—';
  return new Date(d).toLocaleTimeString('en-IN', {
    ...(opts || { hour: '2-digit', minute: '2-digit' }),
    timeZone: IST,
  });
}

export function formatDateTime(d, opts) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-IN', {
    ...(opts || {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }),
    timeZone: IST,
  });
}

/** yyyy-mm-dd of the instant in IST, for <input type="date">. */
export function toDateInput(d) {
  if (!d) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(d));
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${v.year}-${v.month}-${v.day}`;
}

/** Today's date in IST as yyyy-mm-dd. */
export function istToday() {
  return toDateInput(new Date());
}

/** Current month in IST as yyyy-mm, for <input type="month"> / forMonth. */
export function istMonthKey() {
  return istToday().slice(0, 7);
}

/** Current IST wall-clock time as HH:mm, for <input type="time">. */
export function istTimeInput() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${v.hour}:${v.minute}`;
}

/** "2026-12" -> "Dec 2026" (month keys are IST business months). */
export function formatMonthKey(key) {
  if (!key) return '—';
  const d = new Date(`${key}-01T12:00:00Z`);
  return Number.isNaN(d.getTime())
    ? key
    : d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: IST });
}

export function daysLabel(days) {
  if (days === null || days === undefined) return '—';
  if (days < 0) return `Expired ${Math.abs(days)}d ago`;
  if (days === 0) return 'Expires today';
  if (days === 1) return '1 day left';
  return `${days} days left`;
}

/** Map remaining days → tone class suffix used across the UI. */
export function daysTone(days) {
  if (days === null || days === undefined) return 'ok';
  if (days < 0) return 'bad';
  if (days <= 7) return 'warn';
  return 'ok';
}

export function initials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
}

/** Fee-month choices: past 6 months + current + next 3, IST based.
 *  Returns [{ value: 'YYYY-MM', label: 'Jan 2027' }, …] oldest first. */
export function feeMonthOptions() {
  const [y, m] = istMonthKey().split('-').map(Number);
  const out = [];
  for (let i = -6; i <= 3; i += 1) {
    const total = y * 12 + (m - 1) + i;
    const yy = Math.floor(total / 12);
    const mm = (total % 12) + 1;
    const value = `${yy}-${String(mm).padStart(2, '0')}`;
    out.push({ value, label: formatMonthKey(value) });
  }
  return out;
}
