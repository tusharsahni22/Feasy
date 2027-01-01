import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import routes from './routes/index.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { env } from './config/env.js';
import { iconPngHandler } from './utils/iconPng.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Build and configure the Express app (no DB connection or listen here). */
export function createApp() {
  const app = express();

  // Hide server fingerprint
  app.disable('x-powered-by');

  // Behind the Cloudflare tunnel (one proxy hop): req.ip / req.secure must
  // reflect the real client, otherwise every visitor shares one rate-limit
  // bucket. Trust exactly one hop so clients cannot spoof X-Forwarded-For.
  app.set('trust proxy', 1);

  // Redirect cleartext requests that arrived via the tunnel/proxy to HTTPS
  // (admin login must never happen over http). Localhost / direct local
  // health checks (no x-forwarded-proto: http) are unaffected.
  app.use((req, res, next) => {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const host = String(req.headers.host || '');
    const isLocal = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?$/i.test(host);
    if (proto === 'http' && host && !isLocal) {
      return res.redirect(308, `https://${host}${req.originalUrl}`);
    }
    return next();
  });

  // Security headers on every response.
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self)');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "img-src 'self' data: blob: https:",
        "connect-src 'self'",
        "media-src 'self' blob:",
        "worker-src 'self' blob:",
        "manifest-src 'self'",
        "frame-ancestors 'self'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ')
    );
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Allowed CORS origins: clientUrl plus local development and internal container ports
  const allowedOrigins = [
    env.clientUrl,
    'https://dev.teamironchamps.in',
    'https://dev-admin.teamironchamps.in',
    'http://localhost:5173',
    'http://localhost:8080',
    'http://localhost:8081',
    'http://localhost:8082',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:8080',
  ].filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow mobile apps, curl, server-to-server or un-origined requests
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        // Disallowed origin: simply omit CORS headers (browser blocks the
        // response) instead of erroring the request into a 500.
        return callback(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '512kb' }));
  if (env.nodeEnv !== 'test') app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
  // Reject NoSQL operator keys anywhere in body/query (defence in depth;
  // controllers also validate types). Legit payloads never use $-keys.
  app.use('/api', (req, res, next) => {
    const bad = (v, d = 0) => d <= 10 && (v && typeof v === 'object' && Object.entries(v).some(([k, x]) => k.startsWith('$') || k.includes('.') && !k.includes('@') || bad(x, d + 1)));
    // emails contain dots as values, not keys; dotted keys are operator paths
    if (bad(req.body) || bad(req.query)) return res.status(400).json({ message: 'Invalid request fields' });
    return next();
  });

  // Standard crawler & search engine files (avoids returning SPA index.html)
  // Dynamic PNG app icons (iOS apple-touch-icon ignores SVG).
  app.get('/icons/*.png', iconPngHandler);

  app.get('/robots.txt', (req, res) => {
    res.type('text/plain');
    res.send('User-agent: *\nDisallow: /api/\nDisallow: /workspaces\nDisallow: /audit-logs\n');
  });

  app.get('/sitemap.xml', (req, res) => {
    res.type('application/xml');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${env.clientUrl}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>
  <url><loc>${env.clientUrl}/login</loc><changefreq>monthly</changefreq><priority>0.5</priority></url>
  <url><loc>${env.clientUrl}/checkin</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>
</urlset>`);
  });

  // Location of the built React client (client/dist). In the Docker image this
  // resolves to /app/client/dist; in local dev it usually doesn't exist yet.
  const clientDist = env.clientDist
    ? path.resolve(env.clientDist)
    : path.resolve(__dirname, '../../client/dist');
  const hasClientBuild = fs.existsSync(path.join(clientDist, 'index.html'));

  // Serve the compiled front-end (and its hashed assets) when a build is present.
  if (hasClientBuild) {
    app.use(
      express.static(clientDist, {
        setHeaders: (res, filePath) => {
          if (/\/assets\//.test(filePath)) {
            // Hashed build assets are immutable.
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            // index.html, service workers (sw.js / admin-sw.js), manifest and
            // any other non-hashed file must revalidate so a deploy is never
            // masked by a stale cached copy (SW was served max-age=14400).
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
  }

  // REST API
  app.use('/api', routes);
  app.use('/api', notFound); // JSON 404 for unknown /api/* routes

  if (hasClientBuild) {
    // SPA fallback: send index.html for any non-API GET so client-side routing
    // (React Router) works on refresh and deep links.
    app.use((req, res, next) => {
      if (!['GET', 'HEAD'].includes(req.method) || req.path.startsWith('/api')) return next();
      // Missing asset-like paths (hashed JS/CSS, icons, SW...) must 404, not
      // return SPA HTML with 200 — otherwise a service worker / browser can
      // cache HTML-as-JS and the app blanks after a deploy.
      if (/\.[a-z0-9]{1,10}$/i.test(req.path)) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(404).type('text/plain').send('Not found');
      }
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(path.join(clientDist, 'index.html'));
    });
  } else {
    // API-only mode (development, or before the client has been built).
    app.get('/', (req, res) =>
      res.json({ name: 'Feasy API', docs: '/api/health' })
    );
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
