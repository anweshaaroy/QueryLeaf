import express from 'express';

const router = express.Router();

// Chat & Study Tools endpoints will be implemented in Phase 3
router.post('/ask', (_req, res) => {
  res.status(501).json({
    success: false,
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'Vector search chat endpoint will be implemented in Phase 3.',
    },
  });
});

router.post('/study-tools', (_req, res) => {
  res.status(501).json({
    success: false,
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'Study tools endpoint will be implemented in Phase 3.',
    },
  });
});

export default router;
