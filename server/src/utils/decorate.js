import { remainingDays, subscriptionStatus } from './subscription.js';

/**
 * Roles that may see financial figures. Readonly keeps a basic member
 * list only (no fees/dues, phone, blood group, diet or notes).
 */
export const FINANCIAL_ROLES = ['owner', 'admin', 'accountant', 'staff'];

/**
 * Attach computed subscription fields to a plain student object and strip
 * secrets / role-restricted fields. Works on lean() results or
 * `.toObject()` output.
 *
 * Member device token hashes + user agents are NEVER returned to staff:
 * only the count of remembered devices. (select:false on the subdocument
 * was deliberately not used — saving a student whose devices were loaded
 * without tokenHash could drop/blank the stored hashes.)
 *
 * @param {object} obj plain student
 * @param {number} leadDays expiring-soon window (tenant setting)
 * @param {object} [opts] { role, isSuperAdmin, dues } — role drives field
 *   filtering; dues (from utils/dues computeDues) is attached when given
 *   and the role may see financials.
 */
export function decorateStudent(obj, leadDays = 7, opts = {}) {
  if (!obj) return obj;
  const { role, isSuperAdmin, dues } = opts;
  const isCustomStatus = obj.status === 'paused' || obj.status === 'inactive';
  const {
    memberDevices,
    memberPinHash,
    memberSessionVersion,
    ...rest
  } = obj;

  const now = new Date();
  const out = {
    ...rest,
    remainingDays: remainingDays(obj.subscriptionEnd),
    subscriptionStatus: isCustomStatus
      ? obj.status
      : subscriptionStatus(obj.subscriptionEnd, leadDays),
    memberDeviceCount: Array.isArray(memberDevices)
      ? memberDevices.filter((d) => !d.expiresAt || new Date(d.expiresAt) > now).length
      : 0,
    memberPinSet: Boolean(obj.memberPinSetAt),
  };

  const canSeeFinancials = isSuperAdmin || !role || FINANCIAL_ROLES.includes(role);
  if (dues && canSeeFinancials) {
    out.amountDue = dues.amountDue;
    out.dueLabel = dues.dueLabel;
    out.duesStatus = dues.status;
    out.duesStatusLabel = dues.statusLabel;
    out.duesMessage = dues.message;
    out.lastFee = dues.lastFee;
    out.lastFeeLabel = dues.lastFeeLabel;
    out.nextDue = dues.nextDue;
    out.nextDueLabel = dues.nextDueLabel;
    out.duesForMonth = dues.forMonth;
    out.periodFee = dues.periodFee;
    out.paidThisMonth = dues.paidThisMonth;
    out.paidForPeriod = dues.paidForPeriod;
    out.extendedWithoutFee = Boolean(dues.extendedWithoutFee);
    out.duesDueSoon = Boolean(dues.dueSoon);
    out.duesOverdueDays = dues.overdueDays ?? null;
    out.duesOverdueLabel = dues.overdueLabel || '';
  }

  if (!isSuperAdmin && role === 'readonly') {
    // Basic list only: no financials, contact PII, medical or diet data.
    delete out.baseFee;
    delete out.subjectsFee;
    delete out.monthlyFee;
    delete out.parentPhone;
    delete out.bloodGroup;
    delete out.dietPlan;
    delete out.notes;
  } else if (!isSuperAdmin && role === 'accountant') {
    // Accountants need fees, not medical/diet details.
    delete out.bloodGroup;
    delete out.dietPlan;
  }

  return out;
}
