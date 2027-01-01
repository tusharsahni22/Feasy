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
 * - extension without fee: a ₹0 payment tagged extension_without_fee
 *   waives its whole fee-month cycle (coverage = one month's fee), so
 *   the member owes nothing for that cycle and never appears in dues
 *   pending; the next due is the following cycle at the new expiry.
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
  // ₹0 extension-without-fee rows count: they are the latest fee event
  // for that cycle even though no money moved.
  const rows = [...payments].filter((p) =>
    Number(p.amount) > 0 || p.tag === 'extension_without_fee')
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
  // Collection in the current calendar month is by paidAt (when money
  // arrived), never by the fee month it cleared.
  const paidThisMonth = payments.reduce((sum, p) =>
    (monthKey(p.paidAt || p.createdAt || now) === currentMonth ? sum + (Number(p.amount) || 0) : sum), 0);
  const lastFee = lastFeeOf(payments);
  const lastFeeLabel = !lastFee
    ? 'No fee recorded yet'
    : lastFee.tag === 'extension_without_fee' && !(lastFee.amount > 0)
      ? `Last fee: ${lastFee.forMonthLabel} · Extension without fee ₹0 · granted ${lastFee.paidAtLabel}`
      : `Last fee: ${lastFee.forMonthLabel} · cleared ${lastFee.paidAtLabel} · ${lastFee.tagLabel}`;
  // Fee months waived by a ₹0 extension-without-fee: coverage for that
  // month is the full monthly fee, whatever (if anything) was also paid.
  const waivedMonths = new Set(
    payments
      .filter((p) => p.tag === 'extension_without_fee' && !(Number(p.amount) > 0))
      .map((p) => forMonthOf(p))
  );
  const paidByMonth = new Map();
  for (const p of payments) {
    const fm = forMonthOf(p);
    paidByMonth.set(fm, (paidByMonth.get(fm) || 0) + (Number(p.amount) || 0));
  }
  const coverageOfMonth = (fm) =>
    Math.max(paidByMonth.get(fm) || 0, waivedMonths.has(fm) ? monthlyFee : 0);
  const coverageWhere = (fn) => {
    const monthsSeen = new Set([...paidByMonth.keys(), ...waivedMonths]);
    let total = 0;
    for (const fm of monthsSeen) if (fn(fm)) total += coverageOfMonth(fm);
    return total;
  };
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
    overdueDays: null,
    overdueLabel: '',
    extendedWithoutFee: false,
    waivedMonths: [...waivedMonths],
    dueSoon: false,
    coveredThrough: student.subscriptionEnd || null,
    paidTill: student.subscriptionEnd || null,
  };
  const finish = (patch) => {
    const out = { ...base, ...patch };
    if (out.nextDue?.date) {
      const ms = Date.parse(`${out.nextDue.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
      out.nextDue = { ...out.nextDue, daysUntil: Math.round(ms / 864e5) };
    }
    /* Money already due: how long it has been owed, in IST calendar
       days from the due/since date (nextDue.date) to today. Due date
       itself = "Due today" (0), the day after = "1 day overdue".
       e.g. since 15 Dec 2026 on 1 Jan 2027 = 17 days overdue. */
    if (out.amountDue > 0 && out.nextDue?.date) {
      out.overdueDays = Math.max(0, -(out.nextDue.daysUntil ?? 0));
      out.overdueLabel = out.overdueDays === 0
        ? 'Due today'
        : `${out.overdueDays} ${out.overdueDays === 1 ? 'day' : 'days'} overdue`;
    }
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
    const advancePaid = coverageWhere((fm) => fm >= nextFeeMonth && fm <= addMonthsToKey(nextFeeMonth, 12));
    const amountDue = Math.max(0, periodFee - advancePaid);
    const waived = amountDue === 0
      && [...waivedMonths].some((fm) => fm >= nextFeeMonth && fm <= addMonthsToKey(nextFeeMonth, 12));
    return finish({
      expired: true,
      extendedWithoutFee: waived,
      status: amountDue > 0 ? 'overdue' : waived ? 'extended_without_fee' : 'paid',
      statusLabel: amountDue > 0
        ? `Overdue · expired ${dateLabel(endStr)}`
        : waived
          ? `Extended without fee till ${dateLabel(endStr)}`
          : `Paid till ${dateLabel(endStr)}`,
      paidForPeriod: advancePaid,
      amountDue,
      forMonth: nextFeeMonth,
      dueLabel: amountDue > 0
        ? `Renewal fee for ${monthLabel(nextFeeMonth)} (${planLabel} plan)`
        : waived
          ? `Extended without fee till ${dateLabel(endStr)}`
          : `Paid till ${dateLabel(endStr)}`,
      nextDue: amountDue > 0
        ? { amount: amountDue, date: endStr, forMonth: nextFeeMonth, forMonthLabel: monthLabel(nextFeeMonth) }
        : waived && endStr
          ? {
            amount: periodFee,
            date: businessDateString(addMonths(student.subscriptionEnd, months)),
            forMonth: addMonthsToKey(nextFeeMonth, months),
            forMonthLabel: monthLabel(addMonthsToKey(nextFeeMonth, months)),
          }
          : null,
    });
  }

  if (months === 1) {
    const paidForCycle = coverageWhere((fm) => fm === cycleFeeMonth);
    const waivedCycle = waivedMonths.has(cycleFeeMonth);
    // Advance for the next cycle (incl. overpayment of this cycle).
    // A waived next month counts as fully covered advance.
    const advancePaid = coverageWhere((fm) => fm > cycleFeeMonth)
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
      extendedWithoutFee: waivedCycle,
      dueSoon,
      status: waivedCycle ? 'extended_without_fee' : dueSoon ? 'due_soon' : 'paid',
      statusLabel: waivedCycle
        ? `Extended without fee till ${dateLabel(endStr)}`
        : dueSoon
          ? `Due in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} · paid till ${dateLabel(endStr)}`
          : `Paid till ${dateLabel(endStr)}`,
      paidForPeriod: paidForCycle,
      carryForward: advancePaid,
      amountDue: 0,
      forMonth: cycleFeeMonth,
      dueLabel: waivedCycle
        ? `Extended without fee till ${dateLabel(endStr)}`
        : dueSoon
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
  const paidForPeriod = coverageWhere((fm) => fm >= startMonth && fm <= endMonth);
  const waivedCycle = [...waivedMonths].some((fm) => fm >= startMonth && fm <= endMonth);
  let elapsedMonths = months;
  if (now < end) {
    elapsedMonths = 1;
    while (elapsedMonths < months && addMonths(cycleStart, elapsedMonths) <= now) {
      elapsedMonths += 1;
    }
  }
  const elapsedFee = monthlyFee * elapsedMonths;
  // Only coverage for elapsed months of the cycle settles elapsed fees;
  // a waived future month of the cycle does not clear this month's due.
  const elapsedEndMonth = addMonthsToKey(startMonth, elapsedMonths - 1);
  const paidForElapsed = coverageWhere((fm) => fm >= startMonth && fm <= elapsedEndMonth);
  const amountDue = Math.max(0, elapsedFee - paidForElapsed);
  const advancePaid = coverageWhere((fm) => fm > endMonth)
    + Math.max(0, paidForPeriod - periodFee);
  const nextAmount = Math.max(0, periodFee - advancePaid);
  const dueSoon = amountDue === 0 && daysLeft !== null && daysLeft <= 7 && nextAmount > 0;
  return finish({
    extendedWithoutFee: waivedCycle && amountDue === 0,
    dueSoon,
    status: amountDue > 0 ? 'overdue'
      : waivedCycle ? 'extended_without_fee' : dueSoon ? 'due_soon' : 'paid',
    statusLabel: amountDue > 0
      ? `Overdue · ${planLabel} fee (${monthLabel(startMonth)} – ${monthLabel(endMonth)})`
      : waivedCycle
        ? `Extended without fee till ${dateLabel(endStr)}`
        : dueSoon ? `Due in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} · paid till ${dateLabel(endStr)}` : `Paid till ${dateLabel(endStr)}`,
    paidForPeriod,
    elapsedMonths,
    cycleStartMonth: startMonth,
    cycleEndMonth: endMonth,
    amountDue,
    forMonth: cycleFeeMonth,
    dueLabel: amountDue > 0
      ? `${planLabel} fee (${monthLabel(startMonth)} – ${monthLabel(endMonth)})`
      : waivedCycle
        ? `Extended without fee till ${dateLabel(endStr)}`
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
