// Plan feature gating shared by desktop admin (mobile has its own copy in
// AdminMobile.jsx — keep labels/plans in sync). Effective features come
// from the auth payload: plan features on by default, super-admin
// overrides unlock out-of-plan features, so an override reads as unlocked
// here automatically. Super admins are never locked.
export const FEATURE_META = {
  landing: ['Landing page', 'Starter'],
  memberApp: ['Member app', 'Starter'],
  qrAttendance: ['QR attendance', 'Growth'],
  gpsCheckin: ['GPS check-in', 'Growth'],
  notices: ['Notices', 'Growth'],
  enquiries: ['Enquiries', 'Growth'],
  diet: ['Diet plans', 'Pro'],
  discounts: ['Discounts', 'Pro'],
  reminders: ['Reminders', 'Pro'],
  whatsapp: ['WhatsApp', 'Starter'],
  reports: ['Reports', 'Growth'],
  audit: ['Audit logs', 'Pro'],
  customDomain: ['Custom domain', 'Pro'],
  doorUnlock: ['Door unlock', 'Enterprise'],
  multiBranch: ['Multi-branch', 'Enterprise'],
  whiteLabel: ['White label', 'Enterprise'],
};

/** Returns { key, label, plan } when locked, else null. Unknown feature
 *  state (tenant not loaded yet) never locks — the API still enforces. */
export function lockedFeature(tenant, user, key) {
  const meta = FEATURE_META[key];
  if (!meta || user?.isSuperAdmin || !tenant?.features) return null;
  if (tenant.features[key]) return null;
  return {
    key,
    label: meta[0],
    plan: tenant.featureRequiredPlan?.[key]?.name || meta[1],
  };
}

export const planLabel = (plan) =>
  plan ? plan.charAt(0).toUpperCase() + plan.slice(1) : 'Growth';

export const waNumber = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length === 10 ? `91${digits}` : digits;
};
