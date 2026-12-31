import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';
const MIN_SECRET_LEN = 32;

/**
 * Resolve a signing secret. Never fall back to a hardcoded value:
 * - production: missing/short secret is a fatal startup error.
 * - development: missing/short secret gets an ephemeral random secret
 *   (tokens simply stop working across restarts) with a loud warning.
 */
function resolveJwtSecret() {
  const value = process.env.JWT_SECRET || '';
  if (value.length >= MIN_SECRET_LEN) return value;
  if (isProd) {
    throw new Error(
      `JWT_SECRET is ${value ? `too short (<${MIN_SECRET_LEN} chars)` : 'missing'}; refusing to start in production`
    );
  }
  console.warn(
    `⚠ JWT_SECRET ${value ? `is too short (<${MIN_SECRET_LEN} chars)` : 'is not set'} — using an ephemeral dev secret. ` +
      'Sessions will not survive a restart. Set a strong JWT_SECRET (>=32 chars).'
  );
  return crypto.randomBytes(32).toString('hex');
}

const jwtSecret = resolveJwtSecret();

/**
 * Member tokens use a separate secret from staff tokens so one cannot be
 * used to forge the other. MEMBER_JWT_SECRET if set (>=32 chars), otherwise
 * derived from the staff secret via HMAC with a fixed domain label.
 */
function resolveMemberSecret() {
  const value = process.env.MEMBER_JWT_SECRET || '';
  if (value.length >= MIN_SECRET_LEN) return value;
  if (value && isProd) {
    throw new Error(`MEMBER_JWT_SECRET is too short (<${MIN_SECRET_LEN} chars); refusing to start in production`);
  }
  if (value) {
    console.warn(`⚠ MEMBER_JWT_SECRET is too short (<${MIN_SECRET_LEN} chars) — deriving member secret from JWT_SECRET instead.`);
  }
  return crypto.createHmac('sha256', jwtSecret).update('feasy-member-jwt-v1').digest('hex');
}

/**
 * Centralised, typed access to environment configuration for Feasy SaaS.
 */
export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/feasy',
  // Build indexes automatically. Fine for small deployments; set
  // MONGO_AUTO_INDEX=false on very large Atlas collections and manage indexes explicitly.
  mongoAutoIndex: process.env.MONGO_AUTO_INDEX !== 'false',
  jwtSecret,
  memberJwtSecret: resolveMemberSecret(),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  // Absolute path to the built client (client/dist). Blank = auto-detect relative to server.
  clientDist: process.env.CLIENT_STATIC_DIR || '',
  instituteName: process.env.INSTITUTE_NAME || 'Feasy Workspace',
  businessType: process.env.BUSINESS_TYPE || 'education',
  defaultCountryCode: process.env.DEFAULT_COUNTRY_CODE || '91',

  whatsapp: {
    token: process.env.WHATSAPP_TOKEN || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v20.0',
    templateName: process.env.WHATSAPP_TEMPLATE_NAME || '',
    templateLang: process.env.WHATSAPP_TEMPLATE_LANG || 'en',
  },

  sms: {
    provider: process.env.SMS_PROVIDER || '',
    apiKey: process.env.SMS_API_KEY || '',
    senderId: process.env.SMS_SENDER_ID || '',
  },
};

export const isWhatsAppConfigured = () =>
  Boolean(env.whatsapp.token && env.whatsapp.phoneNumberId);

export const isSmsConfigured = () =>
  Boolean(env.sms.provider && env.sms.apiKey);
