import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import Tenant from '../models/Tenant.js';
import User from '../models/User.js';
import Settings from '../models/Settings.js';
import ClassPlan from '../models/ClassPlan.js';
import Subject from '../models/Subject.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createFailLimiter } from '../utils/rateLimit.js';
import crypto from 'node:crypto';
import { logAudit } from '../services/auditService.js';
import { EMAIL_RE } from '../utils/validate.js';

const BUSINESS_TYPES = ['education', 'gym', 'library', 'general'];
const RESERVED_SLUGS = new Set([
  'api', 'admin', 'www', 'login', 'register', 'member', 'checkin',
  'workspaces', 'settings', 'dashboard', 'health', 'public', 'auth',
]);

// Staff login limiter: account+IP keyed, pruned, exponential backoff.
const loginLimiter = createFailLimiter({ maxFails: 10, baseLockMs: 15 * 60 * 1000, maxLockMs: 2 * 60 * 60 * 1000 });
// Dummy hash so unknown-email logins spend the same bcrypt time as real ones.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10);

function signToken(user) {
  return jwt.sign(
    {
      userId: user._id, tenantId: user.tenantId, role: user.role,
      isSuperAdmin: user.isSuperAdmin, tv: user.tokenVersion || 0,
    },
    env.jwtSecret,
    { expiresIn: '7d' }
  );
}

// POST /api/auth/register
// Restricted: superadmin-only once the first user exists (the very first
// registration bootstraps the platform superadmin). Workspace owners
// cannot provision new tenants. The new owner's token is NOT returned
// to the provisioning admin.
export const register = asyncHandler(async (req, res) => {
  const { orgName, slug, name, email, password, phone, businessType } = req.body || {};

  if (
    typeof orgName !== 'string' || typeof name !== 'string' ||
    typeof email !== 'string' || typeof password !== 'string' ||
    !orgName.trim() || !name.trim() || !email.trim() || !password
  ) {
    throw new ApiError(400, 'Organization name, user name, email, and password are required');
  }
  if (orgName.trim().length > 120 || name.trim().length > 120) {
    throw new ApiError(400, 'Organization and user names must be 120 characters or less');
  }
  if (!EMAIL_RE.test(email.trim())) {
    throw new ApiError(400, 'A valid email address is required');
  }
  if (password.length < 6 || password.length > 128) {
    throw new ApiError(400, 'Password must be between 6 and 128 characters');
  }
  if (phone !== undefined && phone !== '' && (typeof phone !== 'string' || phone.trim().length > 20)) {
    throw new ApiError(400, 'Phone must be text of 20 characters or less');
  }
  if (businessType !== undefined && !BUSINESS_TYPES.includes(businessType)) {
    throw new ApiError(400, `businessType must be one of: ${BUSINESS_TYPES.join(', ')}`);
  }

  const userCount = await User.countDocuments();
  const isBootstrap = userCount === 0;
  if (!isBootstrap && !req.user?.isSuperAdmin) {
    throw new ApiError(403, 'Public registration is disabled. Only platform administrators can provision new workspaces.');
  }

  const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
  if (existingUser) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  // Derive slug or sanitize provided slug
  const finalSlug = (typeof slug === 'string' && slug.trim() ? slug : orgName)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/g, '');
  if (finalSlug.length < 3 || RESERVED_SLUGS.has(finalSlug)) {
    throw new ApiError(400, 'Workspace identifier must be at least 3 characters and not a reserved word');
  }

  const existingTenant = await Tenant.findOne({ slug: finalSlug });
  if (existingTenant) {
    throw new ApiError(409, `Workspace identifier "${finalSlug}" is already taken`);
  }

  let tenant;
  let user;
  try {
    tenant = await Tenant.create({
      name: orgName.trim(),
      slug: finalSlug,
      businessType: businessType || env.businessType || 'gym',
    });

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      phone: typeof phone === 'string' ? phone.trim() : '',
      tenantId: tenant._id,
      role: 'owner',
      isSuperAdmin: isBootstrap, // First ever user becomes superadmin
    });

// Automatically seed default starter tiers / plans & add-ons for the new workspace
  const bType = tenant.businessType || 'gym';
  let defaultTiers = [];
  let defaultAddons = [];

  if (bType === 'gym') {
    defaultTiers = [
      { name: 'Standard Gym Pass', order: 1, baseMonthlyFee: 1500 },
      { name: 'Strength & Cardio Tier', order: 2, baseMonthlyFee: 2200 },
      { name: 'VIP All-Access Pass', order: 3, baseMonthlyFee: 3500 },
    ];
    defaultAddons = [
      { name: 'Personal Trainer 1-on-1', code: 'PT-101', addOnFee: 2000 },
      { name: 'Steam / Sauna Access', code: 'SPA', addOnFee: 500 },
      { name: 'Dedicated Locker', code: 'LCK', addOnFee: 300 },
    ];
  } else if (bType === 'library') {
    defaultTiers = [
      { name: 'Standard Reading Hall', order: 1, baseMonthlyFee: 800 },
      { name: 'Reserved Cabin Desk', order: 2, baseMonthlyFee: 1500 },
      { name: '24/7 Night Owl Seat', order: 3, baseMonthlyFee: 2000 },
    ];
    defaultAddons = [
      { name: 'Personal Locker', code: 'LCK', addOnFee: 250 },
      { name: 'High-Speed Wi-Fi Boost', code: 'WIFI', addOnFee: 200 },
    ];
  } else if (bType === 'general') {
    defaultTiers = [
      { name: 'Basic Tier', order: 1, baseMonthlyFee: 1000 },
      { name: 'Pro Tier', order: 2, baseMonthlyFee: 2500 },
      { name: 'Enterprise Tier', order: 3, baseMonthlyFee: 5000 },
    ];
    defaultAddons = [
      { name: 'Priority Support', code: 'SUP', addOnFee: 500 },
      { name: 'Extra Storage / Add-on', code: 'STR', addOnFee: 300 },
    ];
  } else {
    // education
    defaultTiers = [
      { name: 'Class 8', order: 8, baseMonthlyFee: 1000 },
      { name: 'Class 9', order: 9, baseMonthlyFee: 1200 },
      { name: 'Class 10', order: 10, baseMonthlyFee: 1500 },
    ];
    defaultAddons = [
      { name: 'Mathematics', code: 'MATH', addOnFee: 300 },
      { name: 'Science', code: 'SCI', addOnFee: 300 },
    ];
  }

  const createdTiers = await ClassPlan.insertMany(
    defaultTiers.map((t) => ({ ...t, tenantId: tenant._id }))
  );

  if (createdTiers.length > 0 && defaultAddons.length > 0) {
    const primaryTier = createdTiers[0]._id;
    await Subject.insertMany(
      defaultAddons.map((s) => ({
        ...s,
        tenantId: tenant._id,
        classPlan: primaryTier,
        active: true,
      }))
    );
  }
  } catch (err) {
    // Roll back: never leave an orphan tenant / owner / seeded plans.
    if (tenant?._id) {
      await Promise.allSettled([
        Subject.deleteMany({ tenantId: tenant._id }),
        ClassPlan.deleteMany({ tenantId: tenant._id }),
        User.deleteMany({ tenantId: tenant._id }),
        Tenant.findByIdAndDelete(tenant._id),
      ]);
    }
    throw err;
  }

  await logAudit({
    tenantId: tenant._id,
    user: req.user || user,
    action: 'workspace.create',
    entityType: 'Tenant',
    entityId: tenant._id,
    description: `Created workspace "${tenant.name}" (${tenant.slug}) with owner ${user.email}`,
    changes: { slug: tenant.slug, businessType: tenant.businessType, ownerEmail: user.email },
    ip: req.ip,
  });
  if (req.user && String(req.tenantId) !== String(tenant._id)) {
    await logAudit({
      tenantId: req.tenantId, user: req.user, action: 'workspace.create',
      entityType: 'Tenant', entityId: tenant._id,
      description: `Provisioned workspace "${tenant.name}" (${tenant.slug})`,
      changes: { slug: tenant.slug, ownerEmail: user.email }, ip: req.ip,
    });
  }

  // Only the bootstrap registration returns a session token. A superadmin
  // provisioning someone else's workspace never receives the owner's token.
  res.status(201).json({
    ok: true,
    ...(isBootstrap ? { token: signToken(user) } : {}),
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      isSuperAdmin: Boolean(user.isSuperAdmin),
    },
    tenant: {
      id: tenant._id,
      name: tenant.name,
      slug: tenant.slug,
      businessType: tenant.businessType,
      branding: tenant.branding,
    },
  });
});

// POST /api/auth/login
export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    throw new ApiError(400, 'Email and password are required');
  }
  const normalizedEmail = email.toLowerCase().trim();
  const limitKey = `staff-login:${req.ip}:${normalizedEmail}`;
  loginLimiter.check(limitKey, 'Too many login attempts. Please try again in a few minutes.');

  const user = await User.findOne({ email: normalizedEmail }).populate('tenantId');
  if (!user) {
    await bcrypt.compare(password, DUMMY_PASSWORD_HASH); // timing equalisation
    loginLimiter.recordFail(limitKey);
    throw new ApiError(401, 'Invalid email or password');
  }

  const match = await user.comparePassword(password);
  if (!match) {
    loginLimiter.recordFail(limitKey);
    throw new ApiError(401, 'Invalid email or password');
  }
  loginLimiter.clear(limitKey);

  if (user.status !== 'active') {
    throw new ApiError(403, 'Your account is deactivated');
  }

  if (!user.tenantId || !['active', 'trial'].includes(user.tenantId.status)) {
    throw new ApiError(403, 'Your workspace is inactive or suspended');
  }
  res.setHeader('Cache-Control', 'no-store');

  await logAudit({
    tenantId: user.tenantId._id, user, action: 'auth.login', entityType: 'User',
    entityId: user._id, description: `${user.name} (${user.email}) logged in`,
    changes: { role: user.role }, ip: req.ip,
  });

  const token = signToken(user);

  res.json({
    token,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      isSuperAdmin: Boolean(user.isSuperAdmin),
    },
    tenant: {
      id: user.tenantId._id,
      name: user.tenantId.name,
      slug: user.tenantId.slug,
      businessType: user.tenantId.businessType,
      branding: user.tenantId.branding,
    },
  });
});

// GET /api/auth/me
export const getMe = asyncHandler(async (req, res) => {
  res.json({
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      phone: req.user.phone,
      isSuperAdmin: Boolean(req.user.isSuperAdmin),
    },
    tenant: {
      id: req.tenant._id,
      name: req.tenant.name,
      slug: req.tenant.slug,
      businessType: req.tenant.businessType,
      currency: req.tenant.currency,
      customLabels: req.tenant.customLabels || {},
      branding: req.tenant.branding,
    },
  });
});


// POST /api/auth/change-password {currentPassword, newPassword}
// Bumps tokenVersion so every previously issued JWT is revoked; returns
// a fresh token for the current session.
export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || !currentPassword) {
    throw new ApiError(400, 'Current password is required');
  }
  if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
    throw new ApiError(400, 'New password must be between 6 and 128 characters');
  }
  if (newPassword === currentPassword) {
    throw new ApiError(400, 'New password must be different from the current password');
  }
  const user = await User.findById(req.user._id);
  if (!user) throw new ApiError(404, 'User not found');
  if (!(await user.comparePassword(currentPassword))) {
    throw new ApiError(401, 'Current password is incorrect');
  }
  user.passwordHash = await bcrypt.hash(newPassword, await bcrypt.genSalt(10));
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  await logAudit({
    tenantId: req.tenantId, user, action: 'auth.password.change', entityType: 'User',
    entityId: user._id, description: `${user.name} changed their password (other sessions revoked)`,
    ip: req.ip,
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, message: 'Password changed. Other sessions were signed out.', token: signToken(user) });
});
