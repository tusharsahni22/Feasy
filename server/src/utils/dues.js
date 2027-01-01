import { monthKey, addMonthsToKey, businessDateString, addDaysToDateString } from './dates.js';
import { planToMonths, PLAN_LABELS, addMonths, remainingDays } from './subscription.js';

/**
 * Billing-coverage dues model (shared by dashboard, member app, reminders
 * and the student list so the numbers can never drift apart).
 *
 * A member's subscription window [subscriptionStart, subscriptionEnd] is
 * the coverage they have bought; the current billing cycle is the last
 * `planMonths` months ending at subscriptionEnd. Dues are what is still
 * unpaid for coverage that has started, NOT "monthlyFee minus whatever
 * was paid this calendar month" (which put quarterly/annual members who
 * had paid upfront back into dues every month, and let expired members
 * inflate dues forever).
 *
 * - paused / inactive: no dues (reminders/collection paused with them).
 * - not started yet (start in future): no dues yet.
 * - expired: the renewal fee for the plan, minus advance payments
 *   recorded for months after the old end month.
 * - multi-month plan, in cycle: fee for the elapsed part of the cycle
 *   (monthlyFee x months of the cycle already started) minus payments
 *   allocated to the cycle (by forMonth, falling back to paidAt month).
 *   Paid upfront => 0 for the whole cycle; paying monthly in instalments
 *   => only the current instalment is due. Advance payments for later
 *   months of the cycle count toward the cycle, so they carry forward.
 * - monthly plan, in cycle: monthlyFee minus payments for the current
 *   IST month, minus any excess paid last month (advance carry-forward,
 *   capped at one month's fee).
 *
 * `payments` is the member's payment rows (any order); callers should pass
 * at least the last ~13 months plus future-dated advance rows.
 */

function monthLabel(key) {
  const [y, m] = String(key).split('-').map(Number);
  if (!y || !m) return key;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

const forMonthOf = (p) =>
  /^\d{4}-\d{2}$/.test(p.forMonth || '') ? p.forMonth : monthKey(p.paidAt || p.createdAt || new Date());

const TAG_LABELS = {
  on_time: 'On time', late_fee: 'Late fee', extension: 'Extension',
  extension_without_fee: 'Extension without fee', admission: 'Admission', other: 'Other',
};

function dateLabel(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

/** Most recent payment, described honestly: which fee month it cleared,
 *  when it was actually paid, and its tag. Never inferred from expiry. */
function lastFeeOf(payments) {
  const rows = [...payments].filter((p) => Number(p.amount) > 0)
    .sort((a, b) => new Date(b.paidAt || b.createdAt || 0) - new Date(a.paidAt || a.createdAt || 0));
  const p = rows[0];
  if (!p) return null;
  const fm = forMonthOf(p);
  return {
    amount: Number(p.amount) || 0,
    forMonth: fm,
    forMonthLabel: monthLabel(fm),
    paidAt: p.paidAt || p.createdAt || null,
    paidAtLabel: dateLabel(businessDateString(p.paidAt || p.createdAt || new Date())),
    method: p.method || '',
    tag: p.tag || '',
    customTag: p.customTag || '',
    tagLabel: p.tag === 'other' && p.customTag ? p.customTag : (TAG_LABELS[p.tag] || 'Untagged'),
  };
}

export function computeDues(student, payments = [], now = new Date()) {
  const months = planToMonths(student.plan);
  const monthlyFee = Number(student.monthlyFee) || 0;
  const periodFee = monthlyFee * months;
  const currentMonth = monthKey(now);
  const today = businessDateString(now);
  const planLabel = PLAN_LABELS[student.plan] || 'Monthly';
  const sumWhere = (fn) =>
    payments.reduce((sum, p) => (fn(forMonthOf(p)) ? sum + (Number(p.amount) || 0) : sum), 0);
  // Collection in the current calendar month is by paidAt (when money
  // arrived), never by the fee month it cleared.
  const paidThisMonth = payments.reduce((sum, p) =>
    (monthKey(p.paidAt || p.createdAt || now) === currentMonth ? sum + (Number(p.amount) || 0) : sum), 0);
  const lastFee = lastFeeOf(payments);
  const lastFeeLabel = lastFee
    ? `Last fee: ${lastFee.forMonthLabel} · cleared ${lastFee.paidAtLabel} · ${lastFee.tagLabel}`
    : 'No fee recorded yet';
  const endStr = student.subscriptionEnd ? businessDateString(student.subscriptionEnd) : null;
  const base = {
    amountDue: 0,
    dueLabel: 'No dues',
    status: 'paid',
    statusLabel: endStr ? `Paid till ${dateLabel(endStr)}` : 'No dues',
    lastFee,
    lastFeeLabel,
    nextDue: null,
    nextDueLabel: '',
    paidThisMonth,
    paidForPeriod: 0,
    periodFee,
    monthlyFee,
    planMonths: months,
    forMonth: currentMonth,
    expired: false,
    coveredThrough: student.subscriptionEnd || null,
    paidTill: student.subscriptionEnd || null,
  };
  const finish = (patch) => {
    const out = { ...base, ...patch };
    out.nextDueLabel = out.nextDue
      ? `Next due ₹${out.nextDue.amount} by ${dateLabel(out.nextDue.date)}`
      : '';
    out.message = [out.statusLabel, out.lastFeeLabel, out.nextDueLabel]
      .filter(Boolean).join(' · ');
    return out;
  };

  if (student.status === 'paused' || student.status === 'inactive') {
    const label = student.status === 'paused' ? 'Membership paused' : 'Membership inactive';
    return finish({ status: student.status, statusLabel: label, dueLabel: label });
  }
  if (student.subscriptionStart && businessDateString(student.subscriptionStart) > today) {
    return finish({ status: 'not_started', statusLabel: 'Membership not started yet', dueLabel: 'Membership not started yet' });
  }

  const daysLeft = remainingDays(student.subscriptionEnd, now);
  const expired = daysLeft !== null && daysLeft < 0;
  // Current cycle is anchored to the expiry date: coverage
  // (end - planMonths, end]. Its fee month is the month that cycle
  // started in — e.g. expiry 15 Jan 2027 on a monthly plan is the
  // Dec 2026 fee cycle; the Jan 2027 fee falls due on 15 Jan.
  const cycleStartDate = endStr
    ? businessDateString(addMonths(student.subscriptionEnd, -months))
    : `${currentMonth}-01`;
  const cycleFeeMonth = addDaysToDateString(cycleStartDate, 1).slice(0, 7);
  const nextFeeMonth = endStr
    ? addDaysToDateString(endStr, 1).slice(0, 7)
    : addMonthsToKey(currentMonth, 1);

  if (expired) {
    const advancePaid = sumWhere((fm) => fm >= nextFeeMonth);
    const amountDue = Math.max(0, periodFee - advancePaid);
    return finish({
      expired: true,
      status: amountDue > 0 ? 'overdue' : 'paid',
      statusLabel: amountDue > 0
        ? `Overdue · expired ${dateLabel(endStr)}`
        : `Paid till ${dateLabel(endStr)}`,
      paidForPeriod: advancePaid,
      amountDue,
      forMonth: nextFeeMonth,
      dueLabel: `Renewal fee for ${monthLabel(nextFeeMonth)} (${planLabel} plan)`,
      nextDue: amountDue > 0
        ? { amount: amountDue, date: endStr, forMonth: nextFeeMonth, forMonthLabel: monthLabel(nextFeeMonth) }
        : null,
    });
  }

  if (months === 1) {
    const paidForCycle = sumWhere((fm) => fm === cycleFeeMonth);
    // Advance for the next cycle (incl. overpayment of this cycle).
    const advancePaid = sumWhere((fm) => fm > cycleFeeMonth)
      + Math.max(0, paidForCycle - periodFee);
    const amountDue = Math.max(0, periodFee - paidForCycle);
    const nextAmount = Math.max(0, periodFee - advancePaid);
    if (amountDue > 0) {
      const overdue = today > cycleStartDate;
      return finish({
        status: overdue ? 'overdue' : 'due',
        statusLabel: overdue
          ? `Overdue · fee for ${monthLabel(cycleFeeMonth)} since ${dateLabel(cycleStartDate)}`
          : `Due · fee for ${monthLabel(cycleFeeMonth)}`,
        paidForPeriod: paidForCycle,
        carryForward: advancePaid,
        amountDue,
        forMonth: cycleFeeMonth,
        dueLabel: `Fee for ${monthLabel(cycleFeeMonth)}`,
        nextDue: { amount: amountDue, date: cycleStartDate, forMonth: cycleFeeMonth, forMonthLabel: monthLabel(cycleFeeMonth) },
      });
    }
    const dueSoon = daysLeft !== null && daysLeft <= 7 && nextAmount > 0;
    return finish({
      status: dueSoon ? 'due_soon' : 'paid',
      statusLabel: dueSoon
        ? `Due soon · paid till ${dateLabel(endStr)}`
        : `Paid till ${dateLabel(endStr)}`,
      paidForPeriod: paidForCycle,
      carryForward: advancePaid,
      amountDue: 0,
      forMonth: cycleFeeMonth,
      dueLabel: dueSoon
        ? `Next fee for ${monthLabel(nextFeeMonth)} due by ${dateLabel(endStr)}`
        : `Paid till ${dateLabel(endStr)}`,
      nextDue: nextAmount > 0 && endStr
        ? { amount: nextAmount, date: endStr, forMonth: nextFeeMonth, forMonthLabel: monthLabel(nextFeeMonth) }
        : null,
    });
  }

  // Multi-month: instalments against the elapsed part of the cycle.
  const end = student.subscriptionEnd ? new Date(student.subscriptionEnd) : now;
  let cycleStart = addMonths(end, -months);
  if (student.subscriptionStart && new Date(student.subscriptionStart) > cycleStart) {
    cycleStart = new Date(student.subscriptionStart);
  }
  const startMonth = monthKey(cycleStart);
  const endMonth = monthKey(end);
  const paidForPeriod = sumWhere((fm) => fm >= startMonth && fm <= endMonth);
  let elapsedMonths = months;
  if (now < end) {
    elapsedMonths = 1;
    while (elapsedMonths < months && addMonths(cycleStart, elapsedMonths) <= now) {
      elapsedMonths += 1;
    }
  }
  const elapsedFee = monthlyFee * elapsedMonths;
  const amountDue = Math.max(0, elapsedFee - paidForPeriod);
  const advancePaid = sumWhere((fm) => fm > endMonth)
    + Math.max(0, paidForPeriod - periodFee);
  const nextAmount = Math.max(0, periodFee - advancePaid);
  const dueSoon = amountDue === 0 && daysLeft !== null && daysLeft <= 7 && nextAmount > 0;
  return finish({
    status: amountDue > 0 ? 'overdue' : dueSoon ? 'due_soon' : 'paid',
    statusLabel: amountDue > 0
      ? `Overdue · ${planLabel} fee (${monthLabel(startMonth)} – ${monthLabel(endMonth)})`
      : dueSoon ? `Due soon · paid till ${dateLabel(endStr)}` : `Paid till ${dateLabel(endStr)}`,
    paidForPeriod,
    elapsedMonths,
    cycleStartMonth: startMonth,
    cycleEndMonth: endMonth,
    amountDue,
    forMonth: cycleFeeMonth,
    dueLabel: amountDue > 0
      ? `${planLabel} fee (${monthLabel(startMonth)} – ${monthLabel(endMonth)})`
      : `Paid till ${dateLabel(endStr)}`,
    nextDue: amountDue > 0
      ? { amount: amountDue, date: cycleStartDate, forMonth: cycleFeeMonth, forMonthLabel: monthLabel(cycleFeeMonth) }
      : nextAmount > 0 && endStr
        ? { amount: nextAmount, date: endStr, forMonth: nextFeeMonth, forMonthLabel: monthLabel(nextFeeMonth) }
        : null,
  });
}

/**
 * Group payment rows by student id for computeDues. Callers fetch a
 * bounded window (see duesPaymentWindow) instead of all history.
 */
export function groupPaymentsByStudent(payments) {
  const map = new Map();
  for (const p of payments) {
    const id = String(p.student?._id || p.student || '');
    if (!id) continue;
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(p);
  }
  return map;
}

/**
 * Mongo filter fragment covering every payment computeDues can count:
 * the last 13 months (longest cycle is annual) plus future advance rows.
 */
export function duesPaymentWindow(now = new Date()) {
  const fromMonth = addMonthsToKey(monthKey(now), -13);
  return {
    $or: [
      { forMonth: { $gte: fromMonth } },
      { paidAt: { $gte: addMonths(now, -13) } },
    ],
  };
}
