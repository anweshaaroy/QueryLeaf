import express from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { setAuthCookie, clearAuthCookie } from '../middleware/authMiddleware.js';
import { claimGuestDataToUser, getQuotaSummary } from '../utils/quotaService.js';

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * GET /api/auth/me
 * Returns current identity (authenticated user or guest) and live quota counts
 */
router.get('/me', async (req, res, next) => {
  try {
    const quota = await getQuotaSummary(req.identity.ownerKey);
    return res.status(200).json({
      success: true,
      isAuthenticated: req.identity.isAuthenticated,
      user: req.identity.user,
      quota,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/register
 * Creates account, claims current guest PDFs/chats into permanent storage, sets JWT cookie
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

    const passwordHash = await bcrypt.hash(password, 10);
    const createdUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
    });

    const claimedDocsCount = await claimGuestDataToUser(
      req.identity.guestOwnerKey,
      createdUser._id
    );

    setAuthCookie(res, createdUser._id);
    const userOwnerKey = `user:${createdUser._id}`;
    const quota = await getQuotaSummary(userOwnerKey);

    return res.status(201).json({
      success: true,
      user: {
        _id: createdUser._id,
        name: createdUser.name,
        email: createdUser.email,
      },
      claimedDocsCount,
      quota,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/login
 * Authenticates user, claims any current guest PDFs, sets JWT cookie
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

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
      });
    }

    const claimedDocsCount = await claimGuestDataToUser(req.identity.guestOwnerKey, user._id);

    setAuthCookie(res, user._id);
    const userOwnerKey = `user:${user._id}`;
    const quota = await getQuotaSummary(userOwnerKey);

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
 * Clears JWT auth cookie and returns to guest workspace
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
