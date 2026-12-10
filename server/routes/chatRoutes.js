import express from 'express';
import mongoose from 'mongoose';
import Document from '../models/Document.js';
import Chunk from '../models/Chunk.js';
import Conversation from '../models/Conversation.js';
import StudyArtifact from '../models/StudyArtifact.js';
import {
  generateEmbeddings,
  retrieveRelevantChunks,
  selectGroundedChunks,
  generateGroundedAnswer,
  generateGroundedAnswerStream,
  generateStudyTools,
} from '../utils/geminiService.js';
import {
  assertCanAskQuestion,
  incrementQuestionUsage,
  getGuestExpiryDate,
  getQuotaSummary,
} from '../utils/quotaService.js';

const router = express.Router();

const ALLOWED_STUDY_MODES = ['summary', 'flashcards', 'quiz'];
const MAX_STUDY_CONTEXT_CHUNKS = 24;

function sampleRepresentativeChunks(allChunks, maxCount = MAX_STUDY_CONTEXT_CHUNKS) {
  if (allChunks.length <= maxCount) return allChunks;

  const sampled = [];
  const step = (allChunks.length - 1) / (maxCount - 1);
  const seen = new Set();

  for (let i = 0; i < maxCount; i++) {
    const idx = Math.round(i * step);
    if (!seen.has(idx)) {
      seen.add(idx);
      sampled.push(allChunks[idx]);
    }
  }
  return sampled;
}

/**
 * Ensures the requested documentId exists, is owned by the current caller, and is ready.
 */
async function requireOwnedReadyDocument(documentId, ownerKey) {
  if (!documentId || !mongoose.isValidObjectId(documentId)) {
    const err = new Error('Please provide a valid documentId.');
    err.statusCode = 400;
    err.code = 'INVALID_DOCUMENT_ID';
    throw err;
  }

  const doc = await Document.findOne({ _id: documentId, ownerKey }).lean();
  if (!doc) {
    const err = new Error('Document not found.');
    err.statusCode = 404;
    err.code = 'DOCUMENT_NOT_FOUND';
    throw err;
  }

  if (doc.status !== 'ready') {
    const err = new Error('Document is not ready for querying yet.');
    err.statusCode = 409;
    err.code = 'DOCUMENT_NOT_READY';
    throw err;
  }

  return doc;
}

async function persistConversationTurn({
  ownerKey,
  documentId,
  question,
  answer,
  citations,
  isAuthenticated,
}) {
  const expiresAt = getGuestExpiryDate(isAuthenticated);

  await Conversation.findOneAndUpdate(
    { ownerKey, documentId },
    {
      $push: {
        messages: {
          $each: [
            { role: 'user', content: question, citations: [] },
            { role: 'assistant', content: answer, citations },
          ],
        },
      },
      $set: { expiresAt },
    },
    { upsert: true, new: true }
  );
}

function validateQuestionInput(question) {
  if (typeof question !== 'string' || question.trim().length === 0) {
    const err = new Error('Please enter a non-empty question.');
    err.statusCode = 400;
    err.code = 'INVALID_QUESTION';
    throw err;
  }

  const clean = question.trim();
  if (clean.length > 2000) {
    const err = new Error('Question must be 2000 characters or fewer.');
    err.statusCode = 400;
    err.code = 'QUESTION_TOO_LONG';
    throw err;
  }
  return clean;
}

/**
 * GET /api/chat/history/:documentId
 * Loads persisted conversation messages for the owned PDF
 */
router.get('/history/:documentId', async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const { ownerKey } = req.identity;

    await requireOwnedReadyDocument(documentId, ownerKey);

    const convo = await Conversation.findOne({ ownerKey, documentId }).lean();
    return res.status(200).json({
      success: true,
      messages: convo?.messages || [],
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/chat/history/:documentId
 * Clears persisted chat messages for the owned PDF
 */
router.delete('/history/:documentId', async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const { ownerKey } = req.identity;

    await requireOwnedReadyDocument(documentId, ownerKey);
    await Conversation.deleteOne({ ownerKey, documentId });

    return res.status(200).json({ success: true });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/chat/ask
 * Standard JSON RAG Q&A (kept compatible with API clients) + persistence + daily quota
 */
router.post('/ask', async (req, res, next) => {
  try {
    const { documentId, question, history } = req.body || {};
    const { ownerKey, isAuthenticated } = req.identity;

    const cleanQuestion = validateQuestionInput(question);
    const doc = await requireOwnedReadyDocument(documentId, ownerKey);
    await assertCanAskQuestion(ownerKey);

    const [queryVector] = await generateEmbeddings([cleanQuestion], {
      taskType: 'RETRIEVAL_QUERY',
    });

    const rawChunks = await retrieveRelevantChunks(documentId, queryVector, 6);
    const groundedChunks = selectGroundedChunks(rawChunks);

    const { answer, citations } = await generateGroundedAnswer({
      question: cleanQuestion,
      documentTitle: doc.fileName,
      chunks: groundedChunks,
      history,
    });

    await Promise.all([
      persistConversationTurn({
        ownerKey,
        documentId,
        question: cleanQuestion,
        answer,
        citations,
        isAuthenticated,
      }),
      incrementQuestionUsage(ownerKey),
    ]);

    const quota = await getQuotaSummary(ownerKey);

    return res.status(200).json({
      success: true,
      answer,
      citations,
      quota,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/chat/ask-stream
 * Server-Sent Events (SSE) live token streaming RAG Q&A + persistence + daily quota
 */
router.post('/ask-stream', async (req, res, next) => {
  try {
    const { documentId, question, history } = req.body || {};
    const { ownerKey, isAuthenticated } = req.identity;

    const cleanQuestion = validateQuestionInput(question);
    const doc = await requireOwnedReadyDocument(documentId, ownerKey);
    await assertCanAskQuestion(ownerKey);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const [queryVector] = await generateEmbeddings([cleanQuestion], {
        taskType: 'RETRIEVAL_QUERY',
      });

      const rawChunks = await retrieveRelevantChunks(documentId, queryVector, 6);
      const groundedChunks = selectGroundedChunks(rawChunks);

      const { answer, citations } = await generateGroundedAnswerStream({
        question: cleanQuestion,
        documentTitle: doc.fileName,
        chunks: groundedChunks,
        history,
        onToken: (delta) => sendEvent({ type: 'token', text: delta }),
      });

      await Promise.all([
        persistConversationTurn({
          ownerKey,
          documentId,
          question: cleanQuestion,
          answer,
          citations,
          isAuthenticated,
        }),
        incrementQuestionUsage(ownerKey),
      ]);

      const quota = await getQuotaSummary(ownerKey);
      sendEvent({ type: 'done', answer, citations, quota });
      res.end();
    } catch (streamErr) {
      sendEvent({
        type: 'error',
        code: streamErr?.code || 'STREAM_ERROR',
        message: streamErr?.message || 'Failed while streaming answer.',
      });
      res.end();
    }
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/chat/study-tools
 * Cached in MongoDB StudyArtifact collection unless forceRegenerate=true
 */
router.post('/study-tools', async (req, res, next) => {
  try {
    const { documentId, mode, count, forceRegenerate = false } = req.body || {};
    const { ownerKey, isAuthenticated } = req.identity;

    if (!ALLOWED_STUDY_MODES.includes(mode)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_STUDY_MODE',
          message: 'Mode must be one of: summary, flashcards, quiz.',
        },
      });
    }

    const doc = await requireOwnedReadyDocument(documentId, ownerKey);

    if (!forceRegenerate) {
      const cached = await StudyArtifact.findOne({ ownerKey, documentId, mode }).lean();
      if (cached?.data) {
        return res.status(200).json({
          success: true,
          mode,
          data: cached.data,
          cached: true,
        });
      }
    }

    const defaultCount = mode === 'flashcards' ? 8 : mode === 'quiz' ? 5 : 0;
    const requestedCount =
      typeof count === 'number' && Number.isFinite(count)
        ? Math.min(15, Math.max(3, Math.round(count)))
        : defaultCount;

    const allChunks = await Chunk.find({ documentId })
      .sort({ chunkIndex: 1 })
      .select('text pageNumber chunkIndex')
      .lean();

    const representativeChunks = sampleRepresentativeChunks(allChunks);

    const data = await generateStudyTools({
      mode,
      documentTitle: doc.fileName,
      chunks: representativeChunks,
      count: requestedCount,
    });

    await StudyArtifact.findOneAndUpdate(
      { ownerKey, documentId, mode },
      {
        $set: {
          data,
          expiresAt: getGuestExpiryDate(isAuthenticated),
        },
      },
      { upsert: true, new: true }
    );

    return res.status(200).json({
      success: true,
      mode,
      data,
      cached: false,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
