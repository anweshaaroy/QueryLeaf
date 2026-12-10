import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { connectDB, getDbStatus } from './config/db.js';
import { attachIdentity } from './middleware/authMiddleware.js';
import authRoutes from './routes/authRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import chatRoutes from './routes/chatRoutes.js';

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const corsErr = new Error('Origin not allowed by CORS policy.');
      corsErr.statusCode = 403;
      corsErr.code = 'CORS_FORBIDDEN';
      return callback(corsErr);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

const createRateLimiter = (max, message) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message,
        },
      });
    },
  });

const uploadLimiter = createRateLimiter(
  20,
  'Too many PDF uploads from this IP. Please try again in 15 minutes.'
);
const chatLimiter = createRateLimiter(
  60,
  'Too many AI chat requests from this IP. Please try again shortly.'
);

// Root & health check endpoints
app.get('/', (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'queryleaf-server',
    health: '/api/health',
  });
});

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'queryleaf-server',
    dbStatus: getDbStatus(),
  });
});

// API Routes (attach guest/user identity to all /api routes except /api/health)
app.use('/api/auth', attachIdentity, authRoutes);
app.use('/api/documents/upload', uploadLimiter);
app.use('/api/documents', attachIdentity, documentRoutes);
app.use('/api/chat', attachIdentity, chatLimiter, chatRoutes);

// 404 fallback for unknown API routes
app.use('/api', (_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: 'Requested API endpoint does not exist.',
    },
  });
});

// Global error envelope
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded PDF exceeds the 15 MB file size limit.'
        : err.message;
    return res.status(400).json({
      success: false,
      error: {
        code: err.code || 'UPLOAD_ERROR',
        message,
      },
    });
  }

  const statusCode = err?.statusCode || (err?.name === 'ValidationError' ? 400 : 500);
  const code = err?.code || (statusCode === 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR');
  const message =
    statusCode === 500 && process.env.NODE_ENV === 'production'
      ? 'An unexpected server error occurred.'
      : err?.message || 'An unexpected error occurred.';

  if (statusCode >= 500) {
    console.error(`[Error ${statusCode}]`, err);
  }

  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
    },
  });
});

async function startServer() {
  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`[Server] QueryLeaf API running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('[Startup Failed]', err.message);
    process.exit(1);
  }
}

startServer();
