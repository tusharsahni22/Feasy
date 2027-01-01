export const PLAN_OPTIONS = [
  { value: 'monthly', label: 'Monthly', months: 1 },
  { value: 'quarterly', label: 'Quarterly', months: 3 },
  { value: 'half_yearly', label: 'Half-yearly', months: 6 },
  { value: 'annual', label: 'Annual', months: 12 },
];

export const PLAN_LABELS = Object.fromEntries(
  PLAN_OPTIONS.map((p) => [p.value, p.label])
);

export const PLAN_MONTHS = Object.fromEntries(
  PLAN_OPTIONS.map((p) => [p.value, p.months])
);

export const CHANNELS = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'sms', label: 'SMS' },
];

export const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'bank', label: 'Bank transfer' },
  { value: 'other', label: 'Other' },
];

export const CURRENCY_OPTIONS = [
  { value: 'INR', label: '₹ Indian Rupee' },
  { value: 'USD', label: '$ US Dollar' },
  { value: 'EUR', label: '€ Euro' },
  { value: 'GBP', label: '£ British Pound' },
  { value: 'AED', label: 'AED Dirham' },
];

export const CURRENCY_SYMBOLS = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  AED: 'AED ',
};

/* What kind of fee a payment was — chosen while recording, shown as a
   pill everywhere the payment appears. ''/missing = recorded before
   tags existed, shown honestly as "Untagged". */
export const PAYMENT_TAGS = [
  { value: 'on_time', label: 'On time', color: '#2dd4bf' },
  { value: 'late_fee', label: 'Late fee', color: '#fb7185' },
  { value: 'extension', label: 'Extension', color: '#6e7bf2' },
  { value: 'extension_without_fee', label: 'Extension without fee', color: '#a78bfa' },
  { value: 'admission', label: 'Admission', color: '#f5a623' },
  { value: 'other', label: 'Other', color: '#38bdf8' },
];

export const PAYMENT_TAG_LABELS = Object.fromEntries(
  PAYMENT_TAGS.map((t) => [t.value, t.label])
);

/** Display label for a payment's tag (custom text wins for 'other'). */
export function paymentTagLabel(payment) {
  if (!payment?.tag) return 'Untagged';
  if (payment.tag === 'other' && payment.customTag) return payment.customTag;
  return PAYMENT_TAG_LABELS[payment.tag] || payment.tag;
}

export function paymentTagColor(payment) {
  return PAYMENT_TAGS.find((t) => t.value === payment?.tag)?.color || '#94a3b8';
}
