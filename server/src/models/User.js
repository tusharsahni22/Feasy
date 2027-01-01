import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    phone: { type: String, trim: true, default: '' },
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['owner', 'admin', 'accountant', 'staff', 'readonly'],
      default: 'staff',
    },
    isSuperAdmin: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    // Bumped on password change/reset to revoke all outstanding JWTs.
    tokenVersion: { type: Number, default: 0 },
    // Set on every successful staff login; null = never signed in.
    lastLoginAt: { type: Date, default: null },
    // Staff gate credential (door/attendance): ID shown in admin app,
    // 4-digit PIN (bcrypt) set by owner/super or self after login.
    gateId: { type: String, default: '', index: true },
    gatePinHash: { type: String, default: '' },
    gateEnabled: { type: Boolean, default: false },
    gatePinSetAt: { type: Date, default: null },
  },
  { timestamps: true }
);

userSchema.methods.comparePassword = async function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.index({ tenantId: 1, gateId: 1 }, { unique: true, partialFilterExpression: { gateId: { $type: 'string', $gt: '' } }, name: 'tenant_gate_unique' });
export default mongoose.model('User', userSchema);

