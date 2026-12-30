import { monthKey, addMonthsToKey, businessDateString } from './dates.js';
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

export function computeDues(student, payments = [], now = new Date()) {
  const months = planToMonths(student.plan);
  const monthlyFee = Number(student.monthlyFee) || 0;
  const periodFee = monthlyFee * months;
  const currentMonth = monthKey(now);
  const planLabel = PLAN_LABELS[student.plan] || 'Monthly';
  const sumWhere = (fn) =>
    payments.reduce((sum, p) => (fn(forMonthOf(p)) ? sum + (Number(p.amount) || 0) : sum), 0);
  const paidThisMonth = sumWhere((fm) => fm === currentMonth);
  const base = {
    amountDue: 0,
    dueLabel: 'No dues',
    paidThisMonth,
    paidForPeriod: paidThisMonth,
    periodFee,
    monthlyFee,
    planMonths: months,
    forMonth: currentMonth,
    expired: false,
    coveredThrough: student.subscriptionEnd || null,
  };

  if (student.status === 'paused' || student.status === 'inactive') {
    return { ...base, dueLabel: student.status === 'paused' ? 'Membership paused' : 'Membership inactive' };
  }
  if (student.subscriptionStart && businessDateString(student.subscriptionStart) > businessDateString(now)) {
    return { ...base, dueLabel: 'Membership not started yet' };
  }

  const daysLeft = remainingDays(student.subscriptionEnd, now);
  const expired = daysLeft !== null && daysLeft < 0;

  if (expired) {
    const endMonth = monthKey(student.subscriptionEnd);
    const advancePaid = sumWhere((fm) => fm > endMonth);
    return {
      ...base,
      expired: true,
      paidForPeriod: advancePaid,
      amountDue: Math.max(0, periodFee - advancePaid),
      dueLabel: `Renewal fee (${planLabel} plan)`,
    };
  }

  if (months === 1) {
    // Excess paid last month (e.g. two months paid at once) carries forward.
    const prevMonth = addMonthsToKey(currentMonth, -1);
    const paidPrevMonth = sumWhere((fm) => fm === prevMonth);
    const carryForward = Math.min(monthlyFee, Math.max(0, paidPrevMonth - monthlyFee));
    const paidForPeriod = paidThisMonth + carryForward;
    return {
      ...base,
      paidForPeriod,
      carryForward,
      amountDue: Math.max(0, monthlyFee - paidForPeriod),
      dueLabel: `Fee for ${monthLabel(currentMonth)}`,
    };
  }

  // Multi-month: current cycle is the plan-length window ending at
  // subscriptionEnd (subscriptionStart is the original joining date and
  // is not moved by renewals, so deriving from the end is the only
  // reliable anchor). If the member joined mid-cycle (start after the
  // derived cycle start), the cycle starts at joining.
  const end = student.subscriptionEnd ? new Date(student.subscriptionEnd) : now;
  let cycleStart = addMonths(end, -months);
  if (student.subscriptionStart && new Date(student.subscriptionStart) > cycleStart) {
    cycleStart = new Date(student.subscriptionStart);
  }
  const startMonth = monthKey(cycleStart);
  const endMonth = monthKey(end);
  const paidForPeriod = sumWhere((fm) => fm >= startMonth && fm <= endMonth);

  // Months of this cycle that have started (1..months).
  let elapsedMonths = months;
  if (now < end) {
    elapsedMonths = 1;
    while (elapsedMonths < months && addMonths(cycleStart, elapsedMonths) <= now) {
      elapsedMonths += 1;
    }
  }
  const elapsedFee = monthlyFee * elapsedMonths;
  return {
    ...base,
    paidForPeriod,
    elapsedMonths,
    cycleStartMonth: startMonth,
    cycleEndMonth: endMonth,
    amountDue: Math.max(0, elapsedFee - paidForPeriod),
    dueLabel: `${planLabel} fee (${monthLabel(startMonth)} – ${monthLabel(endMonth)})`,
  };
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
