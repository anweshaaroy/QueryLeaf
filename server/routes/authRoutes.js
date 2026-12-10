import crypto from 'node:crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { setAuthCookie, clearAuthCookie } from '../middleware/authMiddleware.js';
import { claimGuestDataToUser, getQuotaSummary } from '../utils/quotaService.js';

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function generateRecoveryCode() {
  const hex = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

/**
 * GET /api/auth/me
 */
router.get('/me', async (req, res, next) => {
  try {
    const quota = await getQuotaSummary(req.identity.ownerKey);
    return res.status(200).json({
      success: true,
      isAuthenticated: req.identity.isAuthenticated,
      user: req.identity.user,
      googleAuthEnabled: Boolean(process.env.GOOGLE_CLIENT_ID),
      quota,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/register
 * Generates a one-time Recovery Code for self-service password reset without SMTP
 */
router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};

    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_NAME', message: 'Name must be at least 2 characters.' },
      });
    }

    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_EMAIL', message: 'Please enter a valid email address.' },
      });
    }

    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({
        success: false,
        error: { code: 'WEAK_PASSWORD', message: 'Password must be at least 6 characters.' },
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      return res.status(409).json({
        success: false,
        error: { code: 'EMAIL_EXISTS', message: 'An account with this email already exists.' },
      });
    }

    const recoveryCode = generateRecoveryCode();
    const [passwordHash, recoveryCodeHash] = await Promise.all([
      bcrypt.hash(password, 10),
      bcrypt.hash(recoveryCode, 10),
    ]);

    const createdUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      recoveryCodeHash,
      authProvider: 'local',
    });

    const claimedDocsCount = await claimGuestDataToUser(
      req.identity.guestOwnerKey,
      createdUser._id
    );

    setAuthCookie(res, createdUser._id);
    const quota = await getQuotaSummary(`user:${createdUser._id}`);

    return res.status(201).json({
      success: true,
      user: {
        _id: createdUser._id,
        name: createdUser.name,
        email: createdUser.email,
      },
      recoveryCode,
      claimedDocsCount,
      quota,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/login
 */
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({
        success: false,
        error: { code: 'MISSING_CREDENTIALS', message: 'Email and password are required.' },
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

    if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_CREDENTIALS',
          message:
            user && user.authProvider === 'google' && !user.passwordHash
              ? 'This account uses Google Sign-In. Please continue with Google.'
              : 'Invalid email or password.',
        },
      });
    }

    const claimedDocsCount = await claimGuestDataToUser(req.identity.guestOwnerKey, user._id);

    setAuthCookie(res, user._id);
    const quota = await getQuotaSummary(`user:${user._id}`);

    return res.status(200).json({
      success: true,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
      },
      claimedDocsCount,
      quota,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/reset-password
 * Self-service password reset using email + recoveryCode (rotates recoveryCode)
 */
router.post('/reset-password', async (req, res, next) => {
  try {
    const { email, recoveryCode, newPassword } = req.body || {};

    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_EMAIL', message: 'Please enter a valid email address.' },
      });
    }

    if (typeof recoveryCode !== 'string' || recoveryCode.trim().length < 8) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_RECOVERY_CODE', message: 'Please enter your Recovery Key.' },
      });
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        error: { code: 'WEAK_PASSWORD', message: 'New password must be at least 6 characters.' },
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedCode = recoveryCode.trim().toUpperCase();
    const user = await User.findOne({ email: normalizedEmail }).select('+recoveryCodeHash');

    if (!user || !user.recoveryCodeHash || !(await bcrypt.compare(normalizedCode, user.recoveryCodeHash))) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_RECOVERY_CODE',
          message: 'Email or Recovery Key did not match our records.',
        },
      });
    }

    const nextRecoveryCode = generateRecoveryCode();
    const [passwordHash, recoveryCodeHash] = await Promise.all([
      bcrypt.hash(newPassword, 10),
      bcrypt.hash(nextRecoveryCode, 10),
    ]);

    user.passwordHash = passwordHash;
    user.recoveryCodeHash = recoveryCodeHash;
    await user.save();

    return res.status(200).json({
      success: true,
      newRecoveryCode: nextRecoveryCode,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/google
 * Verifies a Google Identity Services ID token and signs in / registers the user
 */
router.post('/google', async (req, res, next) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      return res.status(501).json({
        success: false,
        error: {
          code: 'GOOGLE_AUTH_DISABLED',
          message: 'Google Sign-In is not configured on this server (missing GOOGLE_CLIENT_ID).',
        },
      });
    }

    const { idToken } = req.body || {};
    if (typeof idToken !== 'string' || !idToken.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'MISSING_GOOGLE_TOKEN', message: 'Google ID token is required.' },
      });
    }

    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken.trim())}`
    );
    const payload = await verifyRes.json();

    if (
      !verifyRes.ok ||
      payload.aud !== clientId ||
      payload.email_verified !== 'true' ||
      !payload.email
    ) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_GOOGLE_TOKEN', message: 'Google authentication could not be verified.' },
      });
    }

    const normalizedEmail = String(payload.email).trim().toLowerCase();
    let user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      user = await User.create({
        name: payload.name || normalizedEmail.split('@')[0],
        email: normalizedEmail,
        authProvider: 'google',
        googleId: payload.sub,
      });
    } else if (!user.googleId && payload.sub) {
      user.googleId = payload.sub;
      await user.save();
    }

    const claimedDocsCount = await claimGuestDataToUser(req.identity.guestOwnerKey, user._id);

    setAuthCookie(res, user._id);
    const quota = await getQuotaSummary(`user:${user._id}`);

    return res.status(200).json({
      success: true,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
      },
      claimedDocsCount,
      quota,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/logout
 */
router.post('/logout', async (req, res, next) => {
  try {
    clearAuthCookie(res);
    const quota = await getQuotaSummary(req.identity.guestOwnerKey);
    return res.status(200).json({
      success: true,
      quota,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
