import Student from '../models/Student.js';
import Payment from '../models/Payment.js';
import ReminderLog from '../models/ReminderLog.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { dispatchMessage, renderTemplate, CHANNELS } from '../services/messaging/index.js';
import { getSettings } from '../services/settingsService.js';
import { remainingDays } from '../utils/subscription.js';
import { currencySymbol } from '../utils/currency.js';
import { computeDues, groupPaymentsByStudent, duesPaymentWindow } from '../utils/dues.js';
import { clampLimit } from '../utils/validate.js';
import { isWhatsAppConfigured, isSmsConfigured } from '../config/env.js';
import { logAudit } from '../services/auditService.js';
import { assertFeature } from '../middleware/requireFeature.js';

const DEFAULT_DUES_TEMPLATE =
  'Hello {parentName}, this is a reminder from {institute}. ' +
  "{studentName}'s fee of {currency}{amountDue} is due ({dueLabel}). " +
  'Kindly complete payment at reception. Thank you.';

function formatDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

// POST /api/reminders/send
// body: { studentIds, channel, template?, purpose?: 'expiry'|'dues'|'custom',
//         confirm?, dryRun? }
//
// The expiry template is never sent to dues-only members: each member is
// classified (expiring/expired vs dues) and gets the matching template,
// members with neither are skipped. An explicitly custom template
// (different from the saved expiry template, or purpose:'custom') is
// sent as written. Simulated sends are reported honestly
// (simulated:true + summary) instead of looking delivered.
export const sendReminders = asyncHandler(async (req, res) => {
  const { studentIds, channel, template, purpose, dryRun } = req.body || {};

  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    throw new ApiError(400, 'Select at least one student to remind');
  }
  if (studentIds.length > 200) throw new ApiError(400, 'Too many recipients (max 200 per send)');
  if (!CHANNELS.includes(channel)) {
    throw new ApiError(400, `channel must be one of: ${CHANNELS.join(', ')}`);
  }
  if (channel === 'whatsapp' && !req.user?.isSuperAdmin) assertFeature(req.tenant, 'whatsapp');
  if (purpose !== undefined && !['expiry', 'dues', 'custom'].includes(purpose)) {
    throw new ApiError(400, "purpose must be 'expiry', 'dues' or 'custom'");
  }
  if (template !== undefined && (typeof template !== 'string' || template.length > 2000)) {
    throw new ApiError(400, 'template must be text of 2000 characters or less');
  }

  const settings = await getSettings(req.tenantId);
  const expiryTemplate = settings.reminderTemplate;
  const isCustomTemplate =
    purpose === 'custom' || (template && template.trim() && template !== expiryTemplate);
  const symbol = currencySymbol(settings.currency);
  const leadDays = Number(settings.reminderLeadDays) || 7;
  const configured = channel === 'whatsapp' ? isWhatsAppConfigured() : isSmsConfigured();

  const uniqueIds = [...new Set(studentIds.map(String))];
  const [students, payments] = await Promise.all([
    Student.find({ _id: { $in: uniqueIds }, tenantId: req.tenantId }).populate('classPlan').lean(),
    Payment.find({ tenantId: req.tenantId, ...duesPaymentWindow() })
      .select('student amount forMonth paidAt createdAt tag customTag method')
      .lean(),
  ]);
  const paymentsByStudent = groupPaymentsByStudent(payments);

  const results = [];
  for (const s of students) {
    const days = remainingDays(s.subscriptionEnd);
    const dues = computeDues(s, paymentsByStudent.get(String(s._id)) || []);
    const isExpiringOrExpired = s.status === 'active' && days !== null && days <= leadDays;
    // Expired members get the dues/renewal template ("amount due"), not
    // the expiry template ("0 days left, renews on <past date>").
    const isExpiringSoon = s.status === 'active' && days !== null && days >= 0 && days <= leadDays;
    const hasDues = dues.amountDue > 0;

    let kind;
    let tmpl;
    if (isCustomTemplate) {
      kind = 'custom';
      tmpl = template || expiryTemplate;
    } else if (purpose === 'dues') {
      if (!hasDues) { results.push({ studentId: s._id, name: s.name, status: 'skipped', reason: 'No dues pending' }); continue; }
      kind = 'dues';
      tmpl = template && template !== expiryTemplate ? template : DEFAULT_DUES_TEMPLATE;
    } else if (purpose === 'expiry') {
      if (!isExpiringOrExpired) { results.push({ studentId: s._id, name: s.name, status: 'skipped', reason: 'Not expiring soon' }); continue; }
      kind = 'expiry';
      tmpl = expiryTemplate;
    } else if (isExpiringSoon) {
      kind = 'expiry';
      tmpl = expiryTemplate;
    } else if (hasDues) {
      kind = 'dues';
      tmpl = DEFAULT_DUES_TEMPLATE;
    } else {
      results.push({ studentId: s._id, name: s.name, status: 'skipped', reason: 'No dues and not expiring soon' });
      continue;
    }

    const message = renderTemplate(tmpl, {
      parentName: s.parentName,
      studentName: s.name,
      class: s.classPlan?.name || '',
      days: days === null ? '' : Math.max(0, days),
      endDate: formatDate(s.subscriptionEnd),
      fee: s.monthlyFee,
      amountDue: dues.amountDue,
      dueLabel: dues.dueLabel,
      currency: symbol,
      institute: settings.instituteName,
    });

    if (dryRun === true) {
      results.push({
        studentId: s._id, name: s.name, to: s.parentPhone, status: 'preview',
        kind, simulated: !configured, message,
      });
      continue;
    }

    let outcome;
    try {
      outcome = await dispatchMessage(channel, { to: s.parentPhone, message });
    } catch (err) {
      outcome = { status: 'failed', to: s.parentPhone, error: err.message };
    }

    const log = await ReminderLog.create({
      tenantId: req.tenantId,
      student: s._id,
      channel,
      to: outcome.to || s.parentPhone,
      message,
      status: outcome.status,
      providerMessageId: outcome.providerMessageId,
      error: outcome.error,
      daysRemaining: days,
    });

    results.push({
      studentId: s._id,
      name: s.name,
      to: outcome.to || s.parentPhone,
      status: outcome.status,
      simulated: outcome.status === 'simulated',
      kind,
      error: outcome.error,
      info: outcome.info,
      message,
      logId: log._id,
    });
  }

  const summary = results.reduce((acc, r) => {
    acc[r.status] = (acc[r.status] || 0) + 1;
    return acc;
  }, {});
  const simulatedCount = summary.simulated || 0;

  if (dryRun !== true) {
    await logAudit({
      tenantId: req.tenantId, user: req.user, action: 'reminder.send', entityType: 'Reminder',
      description: `Sent ${channel} reminders: ${Object.entries(summary).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'}`,
      changes: { channel, summary, purpose: purpose || 'auto' }, ip: req.ip,
    });
  }

  res.json({
    channel,
    summary,
    results,
    configured,
    simulated: simulatedCount > 0,
    ...(simulatedCount > 0
      ? { warning: `${simulatedCount} message(s) were simulated — no ${channel} provider is configured, nothing was delivered.` }
      : {}),
    ...(dryRun === true ? { dryRun: true } : {}),
  });
});

// GET /api/reminders?limit=
export const listReminders = asyncHandler(async (req, res) => {
  const logs = await ReminderLog.find({ tenantId: req.tenantId })
    .populate({
      path: 'student',
      select: 'name parentName classPlan',
      populate: { path: 'classPlan', select: 'name' },
    })
    .sort({ sentAt: -1 })
    .limit(clampLimit(req.query.limit, 100, 500))
    .lean();
  res.json(logs);
});
