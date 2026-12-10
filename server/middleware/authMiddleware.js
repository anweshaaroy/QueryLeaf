import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const AUTH_COOKIE = 'ql_token';
const GUEST_COOKIE = 'ql_sid';
const GUEST_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const AUTH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

let warnedMissingSecret = false;

export function getJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16) {
    return process.env.JWT_SECRET;
  }
  if (!warnedMissingSecret) {
    warnedMissingSecret = true;
    console.warn('[Auth] JWT_SECRET not set in server/.env; using ephemeral dev fallback secret.');
  }
  return 'queryleaf-dev-fallback-secret-change-in-env';
}

function signGuestId(uuid) {
  const sig = crypto.createHmac('sha256', getJwtSecret()).update(uuid).digest('hex');
  return `${uuid}.${sig}`;
}

function verifySignedGuestId(cookieValue) {
  if (typeof cookieValue !== 'string' || !cookieValue.includes('.')) return null;
  const [uuid, providedSig] = cookieValue.split('.');
  if (!uuid || !providedSig) return null;

  const expectedSig = crypto.createHmac('sha256', getJwtSecret()).update(uuid).digest('hex');
  const a = Buffer.from(providedSig, 'hex');
  const b = Buffer.from(expectedSig, 'hex');
  if (a.length !== b.length || a.length === 0) return null;
  return crypto.timingSafeEqual(a, b) ? uuid : null;
}

function cookieOptions(maxAge) {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    maxAge,
    path: '/',
  };
}

export function setAuthCookie(res, userId) {
  const token = jwt.sign({ userId: String(userId) }, getJwtSecret(), { expiresIn: '7d' });
  res.cookie(AUTH_COOKIE, token, cookieOptions(AUTH_MAX_AGE_MS));
}

export function clearAuthCookie(res) {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(AUTH_COOKIE, {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    path: '/',
  });
}

/**
 * Attaches req.identity to every /api request:
 * - Authenticated user -> ownerKey: "user:<userId>"
 * - Anonymous visitor  -> ownerKey: "guest:<signedUuid>" (persisted in httpOnly cookie)
 */
export async function attachIdentity(req, res, next) {
  try {
    let guestId = verifySignedGuestId(req.cookies?.[GUEST_COOKIE]);
    if (!guestId) {
      guestId = crypto.randomUUID();
      res.cookie(GUEST_COOKIE, signGuestId(guestId), cookieOptions(GUEST_MAX_AGE_MS));
    }

    const guestOwnerKey = `guest:${guestId}`;
    const token = req.cookies?.[AUTH_COOKIE];

    if (token) {
      try {
        const decoded = jwt.verify(token, getJwtSecret());
        if (decoded?.userId) {
          const user = await User.findById(decoded.userId).select('name email createdAt').lean();
          if (user) {
            req.identity = {
              isAuthenticated: true,
              user,
              ownerKey: `user:${user._id}`,
              guestOwnerKey,
            };
            return next();
          }
        }
      } catch {
        // Expired or invalid JWT: clear stale cookie and fall back to guest session
        clearAuthCookie(res);
      }
    }

    req.identity = {
      isAuthenticated: false,
      user: null,
      ownerKey: guestOwnerKey,
      guestOwnerKey,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}
