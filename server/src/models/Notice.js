import mongoose from 'mongoose';

/**
 * A gym announcement shown to members in the member app until it expires.
 * Tenant-scoped; auto-deleted by the TTL index once expiresAt passes
 * (reads also filter expiresAt > now, since TTL deletion can lag ~60s).
 */
const noticeSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    // Only 'all' (every member of the workspace) is supported for now;
    // the field exists so targeted audiences can be added later.
    audience: { type: String, enum: ['all'], default: 'all' },
    expiresAt: { type: Date, required: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

noticeSchema.index({ tenantId: 1, createdAt: -1 });
// TTL: MongoDB deletes the document once expiresAt is reached.
noticeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('Notice', noticeSchema);
