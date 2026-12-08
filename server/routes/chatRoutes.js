import express from 'express';
import mongoose from 'mongoose';
import Document from '../models/Document.js';
import Chunk from '../models/Chunk.js';
import {
  generateEmbeddings,
  retrieveRelevantChunks,
  selectGroundedChunks,
  generateGroundedAnswer,
  generateStudyTools,
} from '../utils/geminiService.js';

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
 * Validates that documentId is a valid ObjectId and corresponds to a ready Document.
 */
async function requireReadyDocument(documentId) {
  if (!documentId || !mongoose.isValidObjectId(documentId)) {
    const err = new Error('Please provide a valid documentId.');
    err.statusCode = 400;
    err.code = 'INVALID_DOCUMENT_ID';
    throw err;
  }

  const doc = await Document.findById(documentId).lean();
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

/**
 * POST /api/chat/ask
 * Embeds question -> Atlas $vectorSearch -> grounded Gemini answer with [Page X] citations
 */
router.post('/ask', async (req, res, next) => {
  try {
    const { documentId, question, history } = req.body || {};

    if (typeof question !== 'string' || question.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_QUESTION',
          message: 'Please enter a non-empty question.',
        },
      });
    }

    const cleanQuestion = question.trim();
    if (cleanQuestion.length > 2000) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'QUESTION_TOO_LONG',
          message: 'Question must be 2000 characters or fewer.',
        },
      });
    }

    const doc = await requireReadyDocument(documentId);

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

    return res.status(200).json({
      success: true,
      answer,
      citations,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/chat/study-tools
 * Generates structured Summary, Flashcards, or Quiz JSON across the document
 */
router.post('/study-tools', async (req, res, next) => {
  try {
    const { documentId, mode, count } = req.body || {};

    if (!ALLOWED_STUDY_MODES.includes(mode)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_STUDY_MODE',
          message: 'Mode must be one of: summary, flashcards, quiz.',
        },
      });
    }

    const doc = await requireReadyDocument(documentId);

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

    return res.status(200).json({
      success: true,
      mode,
      data,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
