import Attendance from '../models/Attendance.js';
// Auto check-out: nobody stays "inside" forever. Open rows close at
// check-in + 3 hours (typical max session), capped at end of that IST day.
const MAX_MS = 3 * 60 * 60 * 1000;
let sweeping = false;
export async function autoCheckoutSweep(now = new Date()) {
  if (sweeping) return 0;
  sweeping = true;
  try { return await sweep(now); } finally { sweeping = false; }
}
async function sweep(now) {
  const cutoff = new Date(now.getTime() - MAX_MS);
  const open = await Attendance.find({
    status: { $ne: 'absent' },
    checkIn: { $lte: cutoff },
    $or: [{ checkOut: null }, { checkOut: { $exists: false } }],
  }).select('_id checkIn date notes durationMinutes').limit(500).lean();
  let closed = 0;
  for (const row of open) {
    let out = new Date(new Date(row.checkIn).getTime() + MAX_MS);
    // Cap at 23:59 IST on the attendance date (IST = UTC+5:30).
    const dayEnd = new Date(`${row.date}T23:59:00+05:30`);
    if (!Number.isNaN(dayEnd.getTime()) && out > dayEnd && new Date(row.checkIn) < dayEnd) out = dayEnd;
    if (out <= new Date(row.checkIn)) out = new Date(new Date(row.checkIn).getTime() + 60 * 1000);
    const r = await Attendance.updateOne(
      { _id: row._id, checkIn: row.checkIn, $or: [{ checkOut: null }, { checkOut: { $exists: false } }] },
      { $set: { checkOut: out, notes: [row.notes, 'Auto check-out'].filter(Boolean).join(' · ') },
        $inc: { durationMinutes: Math.max(1, Math.round((out - new Date(row.checkIn)) / 60000)) } },
    );
    if (r.modifiedCount) closed += 1;
  }
  return closed;
}
