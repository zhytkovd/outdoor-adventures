import crypto from 'crypto';
import pool from '../../db';

// Lightweight signed session cookie for Berea renters signed in through
// POST /api/rentals/auth. Mirrors Backend/lib/staffAuth.js so renter-only
// endpoints (my reservations, reservation creation, pending cancellation)
// cannot be spoofed by passing another user's B# in the request body or query.

export const RENTER_SESSION_COOKIE = 'oa_renter_session';

const MAX_SESSION_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

function renterSessionSecret() {
  const configured = process.env.RENTER_SESSION_SECRET || process.env.STAFF_SESSION_SECRET;
  if (configured) return configured;

  // Ephemeral random 256-bit fallback per process if no secret is configured yet
  // (never a hardcoded string). Setting STAFF_SESSION_SECRET persists sessions across restarts.
  if (!globalThis.__oapRenterEphemeralSecret) {
    globalThis.__oapRenterEphemeralSecret = crypto.randomBytes(32).toString('base64url');
    console.warn(
      'STAFF_SESSION_SECRET / RENTER_SESSION_SECRET is not set; using an ephemeral in-memory secret for renter sessions.'
    );
  }
  return globalThis.__oapRenterEphemeralSecret;
}

function sign(payload, email) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  return crypto
    .createHmac('sha256', `${renterSessionSecret()}:renter:${normalizedEmail}`)
    .update(payload)
    .digest('base64url');
}

export function createRenterSessionToken(bNumber, email) {
  const cleanBNumber = String(bNumber || '').trim().toUpperCase();
  const encodedUser = Buffer.from(cleanBNumber, 'utf8').toString('base64url');
  const payload = `r1.${encodedUser}.${Date.now()}.${crypto.randomBytes(12).toString('base64url')}`;
  return `${payload}.${sign(payload, email)}`;
}

export function renterSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

function readCookieFromRequest(request, name) {
  const fromNext = request.cookies?.get?.(name)?.value;
  if (fromNext) return fromNext;

  const header = request.headers?.get?.('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

/** Returns the verified active renter account from the signed session cookie, or null. */
export async function getRenterSession(request) {
  const token = readCookieFromRequest(request, RENTER_SESSION_COOKIE);
  if (!token) return null;

  const parts = token.split('.');
  if (parts.length !== 5 || parts[0] !== 'r1') return null;

  const issuedAt = Number(parts[2]);
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > MAX_SESSION_AGE_MS || issuedAt > Date.now() + 60_000) {
    return null;
  }

  let bNumber;
  try {
    bNumber = Buffer.from(parts[1], 'base64url').toString('utf8').trim().toUpperCase();
  } catch {
    return null;
  }
  if (!/^B\d{8}$/.test(bNumber)) return null;

  const [[row]] = await pool.query(
    `SELECT bnumber, email, name, role, is_active FROM users WHERE bnumber = ?`,
    [bNumber]
  );
  if (!row || !row.is_active) return null;

  const payload = parts.slice(0, 4).join('.');
  const signature = Buffer.from(parts[4]);
  const expected = Buffer.from(sign(payload, row.email));
  if (signature.length !== expected.length || !crypto.timingSafeEqual(signature, expected)) {
    return null;
  }

  return {
    userId: `U-${row.bnumber.replace(/^B/i, '')}`,
    bNumber: row.bnumber,
    email: row.email,
    fullName: row.name,
    userType: row.role,
  };
}

/**
 * Use at the top of renter-only route handlers:
 *   const { renter, denied } = await requireRenter(request);
 *   if (denied) return denied;
 */
export async function requireRenter(request) {
  const renter = await getRenterSession(request);
  if (renter) return { renter, denied: null };
  return {
    renter: null,
    denied: Response.json({ error: 'Renter sign-in required.' }, { status: 401 }),
  };
}
