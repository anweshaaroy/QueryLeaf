import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { connectDB, getDbStatus } from './config/db.js';
import documentRoutes from './routes/documentRoutes.js';
import chatRoutes from './routes/chatRoutes.js';

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

app.use(
  cors({
    origin: CLIENT_URL,
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'queryleaf-server',
    dbStatus: getDbStatus(),
  });
});

// API Routes
app.use('/api/documents', documentRoutes);
app.use('/api/chat', chatRoutes);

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
