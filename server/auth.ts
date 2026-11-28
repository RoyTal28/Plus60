import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const COOKIE_NAME = 'pf_session';
const SESSION_SALT = crypto.randomBytes(16).toString('hex');

export function getAppPasscode(): string {
  return (process.env.APP_PASSCODE || '').trim();
}

export function getIngestSecret(): string {
  return (process.env.INGEST_SECRET || '').trim();
}

function signSessionToken(passcode: string): string {
  return crypto
    .createHmac('sha256', `${passcode}:${SESSION_SALT}`)
    .update('personal-feed-auth-v1')
    .digest('hex');
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const map: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    map[key] = val;
  }
  return map;
}

export function isRequestAuthenticated(req: Request): boolean {
  const passcode = getAppPasscode();
  if (!passcode) return true;

  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[COOKIE_NAME];
  if (!token) return false;

  const expected = signSessionToken(passcode);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function setAuthCookie(res: Response, passcode: string): void {
  const token = signSessionToken(passcode);
  const isProd = process.env.NODE_ENV === 'production';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${isProd ? '; Secure' : ''}`
  );
}

export function clearAuthCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export function requirePasscodeMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (isRequestAuthenticated(req)) {
    next();
    return;
  }
  res.status(401).json({ error: 'Passcode required' });
}

export function isLocalhostRequest(req: Request): boolean {
  // Reject if request came through Cloudflare Tunnel / reverse proxy
  if (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']) {
    return false;
  }
  const ip = req.socket.remoteAddress || '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

export function requireIngestAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const secret = getIngestSecret();
  const provided = String(req.headers['x-ingest-secret'] || '').trim();

  if (secret && provided) {
    const a = Buffer.from(secret);
    const b = Buffer.from(provided);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      next();
      return;
    }
    res.status(403).json({ error: 'Invalid X-Ingest-Secret' });
    return;
  }

  if (isLocalhostRequest(req) || isRequestAuthenticated(req)) {
    next();
    return;
  }

  res.status(401).json({ error: 'Unauthorized ingest request' });
}
