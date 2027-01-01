import mongoose from 'mongoose';

/** A fee payment/deposit recorded against a student. */
const paymentSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
      index: true,
    },
    amount: { type: Number, required: true, min: 0 },
    method: {
      type: String,
      // '' = no money moved (extension without fee).
      enum: ['cash', 'upi', 'card', 'bank', 'other', ''],
      default: 'cash',
    },
    // The month this deposit is meant to cover, as "YYYY-MM".
    forMonth: { type: String },
    // What kind of fee this was, for understanding at a glance.
    // '' = recorded before tags existed (shown honestly as untagged).
    tag: {
      type: String,
      enum: ['on_time', 'late_fee', 'extension', 'extension_without_fee', 'admission', 'other', ''],
      default: '',
      index: true,
    },
    // Free-text tag, only when tag === 'other' (max 40 chars, validated
    // in the controller).
    customTag: { type: String, trim: true, maxlength: 40, default: '' },
    note: { type: String, trim: true },
    paidAt: { type: Date, default: () => new Date(), index: true },
    // True when this payment also renewed/extended the subscription.
    renewed: { type: Boolean, default: false },
    discountCode: { type: String, trim: true, uppercase: true, default: '' },
    // Client-supplied idempotency key (Idempotency-Key header or body):
    // a retried/double-submitted collect returns the original payment
    // instead of recording (and renewing) twice.
    idempotencyKey: { type: String, trim: true, default: '' },
    discountAmount: { type: Number, default: 0 },
    discountCodeId: { type: mongoose.Schema.Types.ObjectId, ref: 'DiscountCode', default: null },
    idempotencyHash: { type: String, default: '' },
    previousSubscriptionEnd: { type: Date, default: null },
    newSubscriptionEnd: { type: Date, default: null },
    originalAmount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

paymentSchema.index(
  { tenantId: 1, idempotencyKey: 1 },
  {
    name: 'tenant_idempotency_unique',
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string', $gt: '' } },
  }
);

paymentSchema.index({ tenantId: 1, paidAt: -1 });
paymentSchema.index({ tenantId: 1, forMonth: 1 });
paymentSchema.index({ tenantId: 1, student: 1, paidAt: -1 });
export default mongoose.model('Payment', paymentSchema);

