import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { getSettings } from '../services/settingsService.js';
import { env, isWhatsAppConfigured, isSmsConfigured } from '../config/env.js';
import { DEFAULT_REMINDER_TEMPLATE } from '../models/Settings.js';
import Tenant from '../models/Tenant.js';
import { logAudit } from '../services/auditService.js';
import { EMAIL_RE } from '../utils/validate.js';

// GET /api/settings
export const getSettingsHandler = asyncHandler(async (req, res) => {
  const s = await getSettings(req.tenantId);
  res.json({
    instituteName: s.instituteName,
    businessType: s.businessType || 'education',
    customLabels: s.customLabels || {},
    currency: s.currency,
    reminderTemplate: s.reminderTemplate,
    reminderLeadDays: s.reminderLeadDays,
    branding: s.branding || {},
    defaultTemplate: DEFAULT_REMINDER_TEMPLATE,
    messaging: {
      whatsapp: {
        configured: isWhatsAppConfigured(),
        templateName: env.whatsapp.templateName || null,
      },
      sms: {
        configured: isSmsConfigured(),
        provider: env.sms.provider || null,
      },
      defaultCountryCode: env.defaultCountryCode,
    },
  });
});

const BUSINESS_TYPES = ['education', 'gym', 'library', 'general'];
const BRANDING_FIELDS = ['logoUrl', 'primaryColor', 'receiptHeader', 'contactPhone', 'contactEmail', 'address'];

/**
 * PUT /api/settings
 *
 * Blank-overwrite protection: empty/whitespace strings are IGNORED (a
 * settings form that failed to load must not wipe branding/contact/
 * template). To deliberately clear a field, list it in `clearFields`,
 * e.g. { clearFields: ['branding.contactPhone', 'reminderTemplate'] }
 * (bare branding field names like 'contactPhone' also work).
 * instituteName can never be blanked.
 */
export const updateSettingsHandler = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const { instituteName, businessType, customLabels, currency, reminderTemplate, reminderLeadDays, branding } = body;
  const clearFields = new Set(
    Array.isArray(body.clearFields) ? body.clearFields.filter((f) => typeof f === 'string') : []
  );
  const wantsClear = (name) => clearFields.has(name) || clearFields.has(`branding.${name}`);
  const changed = [];

  // ---- Validate everything before mutating ----
  if (businessType !== undefined && !BUSINESS_TYPES.includes(businessType)) {
    throw new ApiError(400, `businessType must be one of: ${BUSINESS_TYPES.join(', ')}`);
  }
  if (instituteName !== undefined &&
      (typeof instituteName !== 'string' || instituteName.trim().length > 120)) {
    throw new ApiError(400, 'instituteName must be text of 120 characters or less');
  }
  if (currency !== undefined && currency !== '' &&
      (typeof currency !== 'string' || !/^[A-Za-z]{3}$/.test(currency.trim()))) {
    throw new ApiError(400, 'currency must be a 3-letter code (e.g. INR)');
  }
  if (reminderTemplate !== undefined &&
      (typeof reminderTemplate !== 'string' || reminderTemplate.length > 2000)) {
    throw new ApiError(400, 'reminderTemplate must be text of 2000 characters or less');
  }
  let cleanLeadDays;
  if (reminderLeadDays !== undefined) {
    cleanLeadDays = Number(reminderLeadDays);
    if (!Number.isInteger(cleanLeadDays) || cleanLeadDays < 1 || cleanLeadDays > 90) {
      throw new ApiError(400, 'reminderLeadDays must be a whole number between 1 and 90');
    }
  }
  if (customLabels !== undefined) {
    if (!customLabels || typeof customLabels !== 'object' || Array.isArray(customLabels)) {
      throw new ApiError(400, 'customLabels must be an object');
    }
    for (const [k, v] of Object.entries(customLabels)) {
      if (typeof v !== 'string' || v.length > 80 || k.length > 40) {
        throw new ApiError(400, 'customLabels values must be text of 80 characters or less');
      }
    }
  }
  let cleanBranding;
  if (branding !== undefined) {
    if (!branding || typeof branding !== 'object' || Array.isArray(branding)) {
      throw new ApiError(400, 'Invalid branding');
    }
    cleanBranding = {};
    for (const key of BRANDING_FIELDS) {
      if (branding[key] === undefined) continue;
      if (typeof branding[key] !== 'string') throw new ApiError(400, `branding.${key} must be text`);
      const value = branding[key].trim();
      if (value.length > 500) throw new ApiError(400, `branding.${key} is too long`);
      if (value === '' && !wantsClear(key)) continue; // blank = keep existing
      cleanBranding[key] = value;
    }
    if (cleanBranding.contactEmail && !EMAIL_RE.test(cleanBranding.contactEmail)) {
      throw new ApiError(400, 'branding.contactEmail must be a valid email');
    }
    if (cleanBranding.logoUrl && !/^https:\/\//i.test(cleanBranding.logoUrl)) {
      throw new ApiError(400, 'branding.logoUrl must be an https:// link');
    }
    if (cleanBranding.primaryColor && !/^#[0-9a-fA-F]{3,8}$/.test(cleanBranding.primaryColor)) {
      throw new ApiError(400, 'branding.primaryColor must be a hex colour (e.g. #E5A93C)');
    }
    if (cleanBranding.contactPhone && !/^[+\d][\d\s-]{6,19}$/.test(cleanBranding.contactPhone)) {
      throw new ApiError(400, 'branding.contactPhone must be a valid phone number');
    }
  }

  if (req.tenantId) {
    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) throw new ApiError(404, 'Tenant not found');

    if (instituteName !== undefined && instituteName.trim()) {
      tenant.name = instituteName.trim(); changed.push('instituteName');
    }
    if (businessType !== undefined) { tenant.businessType = businessType; changed.push('businessType'); }
    if (customLabels !== undefined) { tenant.customLabels = customLabels; changed.push('customLabels'); }
    if (currency !== undefined && currency.trim()) {
      tenant.currency = currency.trim().toUpperCase(); changed.push('currency');
    }
    if (reminderTemplate !== undefined && (reminderTemplate.trim() || wantsClear('reminderTemplate'))) {
      tenant.reminderTemplate = reminderTemplate.trim(); changed.push('reminderTemplate');
    }
    if (cleanLeadDays !== undefined) { tenant.reminderLeadDays = cleanLeadDays; changed.push('reminderLeadDays'); }
    if (cleanBranding) {
      tenant.branding = tenant.branding || {};
      for (const [key, value] of Object.entries(cleanBranding)) {
        tenant.branding[key] = value;
        changed.push(`branding.${key}`);
      }
      tenant.markModified('branding');
    }
    await tenant.save();

    await logAudit({
      tenantId: req.tenantId, user: req.user, action: 'settings.update', entityType: 'Settings',
      entityId: tenant._id,
      description: `Updated workspace settings (${changed.join(', ') || 'no changes'})`,
      changes: { fields: changed }, ip: req.ip,
    });

    return res.json({
      instituteName: tenant.name,
      businessType: tenant.businessType,
      customLabels: tenant.customLabels || {},
      currency: tenant.currency,
      reminderTemplate: tenant.reminderTemplate || DEFAULT_REMINDER_TEMPLATE,
      reminderLeadDays: tenant.reminderLeadDays,
      branding: tenant.branding || {},
    });
  }

  const s = await getSettings();
  if (instituteName !== undefined && instituteName.trim()) s.instituteName = instituteName.trim();
  if (businessType !== undefined) s.businessType = businessType;
  if (customLabels !== undefined) s.customLabels = customLabels;
  if (currency !== undefined && currency.trim()) s.currency = currency.trim().toUpperCase();
  if (reminderTemplate !== undefined && (reminderTemplate.trim() || wantsClear('reminderTemplate'))) {
    s.reminderTemplate = reminderTemplate.trim();
  }
  if (cleanLeadDays !== undefined) s.reminderLeadDays = cleanLeadDays;
  await s.save();
  res.json({
    instituteName: s.instituteName,
    businessType: s.businessType,
    customLabels: s.customLabels || {},
    currency: s.currency,
    reminderTemplate: s.reminderTemplate,
    reminderLeadDays: s.reminderLeadDays,
  });
});
