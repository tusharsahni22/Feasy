import mongoose from 'mongoose';
import { PLAN_IDS, PLAN_STATUSES, DEFAULT_PLAN } from '../config/plans.js';

const tenantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    businessType: {
      type: String,
      enum: ['education', 'gym', 'library', 'general'],
      default: 'gym',
    },
    currency: { type: String, default: 'INR' },
    // Platform tenant (superadmin's own home workspace, slug feasy-main):
    // never listed/counted as a client workspace in Super Admin.
    isPlatform: { type: Boolean, default: false },
    customLabels: { type: Map, of: String, default: {} },
    branding: {
      logoUrl: { type: String, default: '' },
      primaryColor: { type: String, default: '#E5A93C' },
      receiptHeader: { type: String, default: '' },
      contactPhone: { type: String, default: '' },
      contactEmail: { type: String, default: '', trim: true, lowercase: true },
      address: { type: String, default: '' },
      // Gym GPS for printed-QR check-in (set by admin standing at the gym).
      location: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null },
        radiusM: { type: Number, default: 150 },
      },
    },
    reminderTemplate: { type: String, default: '' },
    reminderLeadDays: { type: Number, default: 7, min: 1 },
    status: {
      type: String,
      enum: ['active', 'suspended', 'trial'],
      default: 'active',
    },
    // --- SaaS plan (Super Admin). Existing tenants need no migration:
    // defaults put them on growth/active with no expiry. ---
    plan: {
      type: String,
      enum: PLAN_IDS,
      default: DEFAULT_PLAN,
    },
    planStatus: {
      type: String,
      enum: PLAN_STATUSES,
      default: 'active',
    },
    planExpiresAt: { type: Date, default: null },
    // Legacy per-tenant feature map. Read-compat only: a true value for
    // a feature beyond the plan counts as a super-admin override unlock
    // (see config/plans.js overrideFeatures). Normalised into
    // featuresOverride (and cleared, except apiAccess) on Super Admin patch.
    features: { type: Map, of: Boolean, default: {} },
    // Super-admin override unlocks for out-of-plan features
    // (feature -> boolean; only true entries are persisted).
    // effective = plan features OR these. Plan changes preserve them.
    featuresOverride: { type: Map, of: Boolean, default: {} },
    // Per-tenant limit overrides; null falls back to the plan limit.
    limits: {
      maxMembers: { type: Number, default: null, min: 0 },
      maxStaff: { type: Number, default: null, min: 0 },
    },
    // Custom domains pointing at this workspace (landing = main,
    // admin panel = admin). Host uniqueness across tenants is enforced
    // in the Super Admin controller.
    // SaaS plan payments recorded by Super Admin (workspace admin sees
    // this history read-only in Admin > More > My Plan).
    planPayments: [
      {
        amount: { type: Number, required: true, min: 0 },
        date: { type: Date, default: () => new Date() },
        method: { type: String, enum: ['upi', 'cash', 'card', 'bank'], default: 'upi' },
        periodFrom: { type: Date, default: null },
        periodTo: { type: Date, default: null },
        note: { type: String, default: '', trim: true, maxlength: 500 },
        recordedBy: { type: String, default: '' },
        createdAt: { type: Date, default: () => new Date() },
      },
    ],
    domains: [
      {
        host: { type: String, required: true, lowercase: true, trim: true },
        type: { type: String, enum: ['main', 'admin'], default: 'main' },
        verified: { type: Boolean, default: false },
        addedAt: { type: Date, default: () => new Date() },
      },
    ],
  },
  { timestamps: true }
);

// Keep legacy `status` and `planStatus` in sync, whichever one was
// changed. Only the changed field drives the other, so a legacy tenant
// with status 'trial' and the default planStatus 'active' is not
// silently flipped on an unrelated save.
tenantSchema.pre('validate', function syncStatus(next) {
  if (this.isModified('planStatus')) {
    if (this.planStatus === 'suspended' || this.planStatus === 'expired') {
      this.status = 'suspended';
    } else if (this.planStatus === 'trial') {
      this.status = 'trial';
    } else if (this.planStatus === 'active') {
      this.status = 'active';
    }
  } else if (this.isModified('status')) {
    if (this.status === 'suspended') this.planStatus = 'suspended';
    else if (this.status === 'trial') this.planStatus = 'trial';
    else if (this.status === 'active' && ['suspended', 'expired'].includes(this.planStatus)) {
      this.planStatus = 'active';
    }
  }
  next();
});

tenantSchema.index({ 'domains.host': 1 }, { unique: true, sparse: true, name: 'domain_host_unique' });
export default mongoose.model('Tenant', tenantSchema);

