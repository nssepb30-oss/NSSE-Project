import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface SessionPayload {
  userId: string;
  username: string;
  role: 'admin' | 'teacher' | 'parent';
  displayName: string;
  exp: number;
}

// In-memory rate limiter for auth endpoints
interface RateEntry {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateEntry>();
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 40;

function checkRateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = rateBuckets.get(key);

  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    next();
    return;
  }

  if (entry.count >= RATE_MAX_REQUESTS) {
    res.status(429).json({ error: 'Too many authentication requests. Please wait a minute and try again.' });
    return;
  }

  entry.count += 1;
  next();
}

// Periodically prune stale buckets
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateBuckets.entries()) {
    if (now > entry.resetAt) rateBuckets.delete(key);
  }
}, 5 * 60 * 1000).unref();

function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPasswordHash(password: string, storedHash: string, storedSalt: string): boolean {
  if (!password || !storedHash || !storedSalt) return false;
  if (!/^[0-9a-f]{32}$/i.test(storedSalt) || !/^[0-9a-f]{128}$/i.test(storedHash)) {
    return false;
  }
  const { hash } = hashPassword(password, storedSalt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;

  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    if (!parsed.userId || !parsed.username || !['admin', 'teacher', 'parent'].includes(parsed.role)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers (no X-Frame-Options so AI Studio preview iframe works)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'nsse-girls-campus-erp', timestamp: new Date().toISOString() });
  });

  // Rate-limited scrypt hashing endpoint
  app.post('/api/auth/hash', checkRateLimit, (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
      return;
    }
    const { hash, salt } = hashPassword(password);
    res.json({ hash, salt });
  });

  // Rate-limited constant-time password verification + signed 12-hour session token
  app.post('/api/auth/verify', checkRateLimit, (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const storedHash = typeof req.body?.hash === 'string' ? req.body.hash : '';
    const storedSalt = typeof req.body?.salt === 'string' ? req.body.salt : '';

    if (password.length < 1 || password.length > 128 || !storedHash || !storedSalt) {
      res.status(400).json({ valid: false, error: 'Missing required credentials.' });
      return;
    }

    const valid = verifyPasswordHash(password, storedHash, storedSalt);
    if (!valid) {
      res.status(401).json({ valid: false, error: 'Invalid username or password.' });
      return;
    }

    const userId = typeof req.body?.userId === 'string' ? req.body.userId.slice(0, 128) : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.slice(0, 100) : '';
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.slice(0, 120) : username;
    const roleRaw = typeof req.body?.role === 'string' ? req.body.role : 'parent';
    const role: 'admin' | 'teacher' | 'parent' =
      roleRaw === 'admin' || roleRaw === 'teacher' || roleRaw === 'parent' ? roleRaw : 'parent';

    const token = userId
      ? signToken({
          userId,
          username,
          role,
          displayName,
          exp: Date.now() + SESSION_TTL_MS,
        })
      : undefined;

    res.json({ valid: true, token });
  });

  // Issue signed session token for verified portal sessions
  app.post('/api/auth/session/issue', checkRateLimit, (req: Request, res: Response) => {
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim().slice(0, 128) : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 100) : '';
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 120) : username;
    const roleRaw = typeof req.body?.role === 'string' ? req.body.role : '';

    if (!userId || !username || !['admin', 'teacher', 'parent'].includes(roleRaw)) {
      res.status(400).json({ error: 'Invalid session parameters.' });
      return;
    }

    const exp = Date.now() + SESSION_TTL_MS;
    const token = signToken({
      userId,
      username,
      role: roleRaw as 'admin' | 'teacher' | 'parent',
      displayName,
      exp,
    });
    res.json({ token, expiresAt: exp });
  });

  // Validate Bearer token
  app.get('/api/auth/verify', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ valid: false, error: 'Invalid or expired session token.' });
      return;
    }
    res.json({ valid: true, session: payload });
  });

  // Ensure unknown /api/* routes return JSON 404 instead of SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const shouldServeStatic = IS_PROD && fs.existsSync(path.join(distDir, 'index.html'));

  if (shouldServeStatic) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NSSE Girls Campus ERP server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
