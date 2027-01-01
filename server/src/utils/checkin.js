import Attendance from '../models/Attendance.js';
import { ApiError } from './ApiError.js';
import { todayString, addDaysToDateString, istToDate, parseDateString } from './dates.js';
import { remainingDays } from './subscription.js';

/**
 * Shared atomic check-in/out toggle: one attendance row per member per IST
 * day (unique index tenantId+studentId+date). Used by member self check-in,
 * public desk check-in and staff scan so the rules cannot drift apart.
 */

export const MIN_CHECKOUT_SECONDS = 60;

/** Gate: only active, unexpired (IST calendar) members may check in. */
export function assertCanCheckIn(student) {
  if (student.status === 'paused') {
    throw new ApiError(403, 'Membership is paused. Please see reception.');
  }
  if (student.status !== 'active') {
    throw new ApiError(403, 'Membership is not active. Please see reception.');
  }
  const daysLeft = remainingDays(student.subscriptionEnd);
  if (daysLeft !== null && daysLeft < 0) {
    throw new ApiError(403, 'Membership expired. Please renew at reception to check in.');
  }
}

/**
 * Close stale open records from previous IST days (member forgot to check
 * out / crossed midnight) so they do not stay "in progress" forever.
 * checkOut is set to the end of that IST day and noted as auto-closed.
 */
async function closeStaleOpenRecords(tenantId, studentId, today) {
  const stale = await Attendance.find({
    tenantId,
    studentId,
    date: { $lt: today },
    status: { $in: ['present', 'late', 'half_day'] },
    $or: [{ checkOut: null }, { checkOut: { $exists: false } }],
  }).limit(31);
  for (const rec of stale) {
    const p = parseDateString(rec.date);
    if (!p) continue;
    const endOfDay = new Date(istToDate(p.year, p.month, p.day + 1).getTime() - 1000);
    const checkIn = rec.checkIn ? new Date(rec.checkIn) : endOfDay;
    const out = endOfDay > checkIn ? endOfDay : checkIn;
    await Attendance.updateOne(
      { _id: rec._id, checkIn: rec.checkIn, $or: [{ checkOut: null }, { checkOut: { $exists: false } }] },
      { $set: { checkOut: out, notes: [rec.notes, 'Auto-closed: no check-out recorded'].filter(Boolean).join(' · ') },
        $inc: { durationMinutes: Math.max(0, Math.floor((out - checkIn) / 60000)) } }
    );
  }
}

/**
 * Toggle today's attendance for a member.
 * Returns { action: 'in'|'out'|'already', attendance, checkedAt }.
 * - No row today (or staff-marked absent) -> check in (absent row is
 *   converted to present, never left absent with a checkOut).
 * - Checked in <60s ago -> 'already' (no accidental instant checkout).
 * - Checked in >=60s ago -> check out.
 * - Already checked out today -> re-open the same row for a second visit
 *   (duration accumulates across visits).
 */
export async function toggleCheckIn({ tenantId, studentId, method = 'qr', gateStudent = null }) {
  const today = todayString();
  const now = new Date();
  await closeStaleOpenRecords(tenantId, studentId, today);

  // Up to a few passes to absorb races (unique index arbitrates creation).
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const existing = await Attendance.findOne({ tenantId, studentId, date: today });

    if (!existing) {
      if (gateStudent) assertCanCheckIn(gateStudent);
      try {
        const created = await Attendance.create({
          tenantId,
          studentId,
          date: today,
          checkIn: now,
          status: 'present',
          method,
          durationMinutes: 0,
        });
        return { action: 'in', attendance: created, checkedAt: created.checkIn };
      } catch (err) {
        if (err.code === 11000) continue; // concurrent check-in won; re-read
        throw err;
      }
    }

    if (existing.status === 'absent') {
      if (gateStudent) assertCanCheckIn(gateStudent);
      const updated = await Attendance.findOneAndUpdate(
        { _id: existing._id, status: 'absent' },
        { $set: { status: 'present', checkIn: now, method, durationMinutes: 0 }, $unset: { checkOut: '' } },
        { new: true }
      );
      if (updated) return { action: 'in', attendance: updated, checkedAt: updated.checkIn };
      continue;
    }

    const isOpen = !existing.checkOut;
    if (isOpen) {
      const elapsedSec = Math.floor((now - new Date(existing.checkIn || now)) / 1000);
      if (elapsedSec < MIN_CHECKOUT_SECONDS) {
        return { action: 'already', attendance: existing, checkedAt: existing.checkIn };
      }
      const addedMinutes = Math.floor(elapsedSec / 60);
      const updated = await Attendance.findOneAndUpdate(
        {
          _id: existing._id, checkIn: existing.checkIn,
          $or: [{ checkOut: null }, { checkOut: { $exists: false } }],
        },
        {
          $set: {
            checkOut: now,
            durationMinutes: (existing.durationMinutes || 0) + addedMinutes,
          },
        },
        { new: true }
      );
      if (updated) return { action: 'out', attendance: updated, checkedAt: updated.checkOut };
      continue;
    }

    // Already checked out today: re-open for another visit.
    if (gateStudent) assertCanCheckIn(gateStudent);
    const updated = await Attendance.findOneAndUpdate(
      { _id: existing._id, checkIn: existing.checkIn, checkOut: existing.checkOut },
      { $set: { status: 'present', checkIn: now, method }, $unset: { checkOut: '' } },
      { new: true }
    );
    if (updated) return { action: 'in', attendance: updated, checkedAt: updated.checkIn };
  }
  throw new ApiError(409, 'Check-in conflict. Please try again.');
}

/**
 * Non-throwing gate check for staff flows: returns a warning object when
 * the member is expired/paused/inactive (staff may still force-mark with
 * an explicit force flag), or null when they may check in normally.
 */
export function membershipWarning(student) {
  const daysLeft = remainingDays(student.subscriptionEnd);
  if (student.status === 'paused') {
    return { code: 'MEMBERSHIP_PAUSED', message: 'Membership is paused.', status: student.status, remainingDays: daysLeft };
  }
  if (student.status !== 'active') {
    return { code: 'MEMBERSHIP_INACTIVE', message: 'Membership is not active.', status: student.status, remainingDays: daysLeft };
  }
  if (daysLeft !== null && daysLeft < 0) {
    return { code: 'MEMBERSHIP_EXPIRED', message: 'Membership expired. Please collect renewal.', status: student.status, remainingDays: daysLeft };
  }
  return null;
}

/**
 * Mark-present only (staff "Mark present"): checks the member in if they
 * are not already in, and NEVER toggles them out. Already inside ->
 * 'already'; already checked out today -> re-opens the row (second visit).
 * Returns { action: 'in'|'already', attendance, checkedAt }.
 */
export async function markPresentCheckIn({ tenantId, studentId, method = 'manual' }) {
  const today = todayString();
  const now = new Date();
  await closeStaleOpenRecords(tenantId, studentId, today);

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const existing = await Attendance.findOne({ tenantId, studentId, date: today });
    if (!existing) {
      try {
        const created = await Attendance.create({
          tenantId, studentId, date: today, checkIn: now,
          status: 'present', method, durationMinutes: 0,
        });
        return { action: 'in', attendance: created, checkedAt: created.checkIn };
      } catch (err) {
        if (err.code === 11000) continue;
        throw err;
      }
    }
    if (existing.status === 'absent') {
      const updated = await Attendance.findOneAndUpdate(
        { _id: existing._id, status: 'absent' },
        { $set: { status: 'present', checkIn: now, method, durationMinutes: 0 }, $unset: { checkOut: '' } },
        { new: true }
      );
      if (updated) return { action: 'in', attendance: updated, checkedAt: updated.checkIn };
      continue;
    }
    if (!existing.checkOut) {
      // Already inside: marking present again must not check them out.
      return { action: 'already', attendance: existing, checkedAt: existing.checkIn };
    }
    const updated = await Attendance.findOneAndUpdate(
      { _id: existing._id, checkOut: { $ne: null } },
      { $set: { status: 'present', checkIn: now, method }, $unset: { checkOut: '' } },
      { new: true }
    );
    if (updated) return { action: 'in', attendance: updated, checkedAt: updated.checkIn };
  }
  throw new ApiError(409, 'Check-in conflict. Please try again.');
}

export { addDaysToDateString };
