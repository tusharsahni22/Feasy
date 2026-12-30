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
      enum: ['cash', 'upi', 'card', 'bank', 'other'],
      default: 'cash',
    },
    // The month this deposit is meant to cover, as "YYYY-MM".
    forMonth: { type: String },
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

export default mongoose.model('Payment', paymentSchema);
