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
const MAX_SUMMARY_CHAT_CHUNKS = 16;
const MAX_MULTI_DOC_COUNT = 5;

function isBroadSummaryQuestion(question = '') {
  const q = String(question).trim();
  // Skip full-document sampling if user targets a specific page (e.g. "summarize page 3")
  if (/\bpage\s*\d+\b/i.test(q)) return false;
  return /\b(summarize|summary|overview|structure|main arguments|key arguments|entire document|whole document|full document|all sections|document outline)\b/i.test(
    q
  );
}

async function retrieveContextChunksForQuestion({ docIds, isMultiDoc, question }) {
  // For broad single-PDF summary/structure questions, sample evenly across all pages
  // so no middle sections are skipped and no embedding API quota is consumed.
  if (!isMultiDoc && isBroadSummaryQuestion(question)) {
    const allChunks = await Chunk.find({ documentId: docIds[0] })
      .sort({ chunkIndex: 1 })
      .select('text pageNumber chunkIndex documentId')
      .lean();

    if (allChunks.length > 0) {
      return sampleRepresentativeChunks(allChunks, MAX_SUMMARY_CHAT_CHUNKS);
    }
  }

  const [queryVector] = await generateEmbeddings([question], {
    taskType: 'RETRIEVAL_QUERY',
  });
  const topK = isMultiDoc ? 8 : 6;
  const rawChunks = await retrieveRelevantChunks(docIds, queryVector, topK);
  return selectGroundedChunks(rawChunks);
}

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
 * Ensures one or more documentIds exist, are owned by the caller, and are ready.
 * Returns { docs, docNameMap, isMultiDoc }.
 */
async function requireOwnedReadyDocuments(rawIds, ownerKey) {
  const uniqueIds = [...new Set(rawIds.filter(Boolean).map(String))];
  if (uniqueIds.length === 0 || uniqueIds.length > MAX_MULTI_DOC_COUNT) {
    const err = new Error(`Please select between 1 and ${MAX_MULTI_DOC_COUNT} valid PDFs.`);
    err.statusCode = 400;
    err.code = 'INVALID_DOCUMENT_ID';
    throw err;
  }

  for (const id of uniqueIds) {
    if (!mongoose.isValidObjectId(id)) {
      const err = new Error('Please provide valid documentId values.');
      err.statusCode = 400;
      err.code = 'INVALID_DOCUMENT_ID';
      throw err;
    }
  }

  const docs = await Document.find({
    _id: { $in: uniqueIds },
    ownerKey,
  }).lean();

  if (docs.length !== uniqueIds.length) {
    const err = new Error('One or more selected documents were not found.');
    err.statusCode = 404;
    err.code = 'DOCUMENT_NOT_FOUND';
    throw err;
  }

  if (docs.some((d) => d.status !== 'ready')) {
    const err = new Error('All selected documents must be ready before querying.');
    err.statusCode = 409;
    err.code = 'DOCUMENT_NOT_READY';
    throw err;
  }

  const docNameMap = {};
  for (const d of docs) {
    docNameMap[String(d._id)] = d.fileName;
  }

  return {
    docs,
    docIds: uniqueIds,
    docNameMap,
    isMultiDoc: uniqueIds.length > 1,
    primaryTitle: docs.map((d) => d.fileName).join(', '),
  };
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
 */
router.get('/history/:documentId', async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const { ownerKey } = req.identity;

    await requireOwnedReadyDocuments([documentId], ownerKey);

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
 */
router.delete('/history/:documentId', async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const { ownerKey } = req.identity;

    await requireOwnedReadyDocuments([documentId], ownerKey);
    await Conversation.deleteOne({ ownerKey, documentId });

    return res.status(200).json({ success: true });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/chat/ask
 * Supports single documentId OR multi-PDF documentIds[]
 */
router.post('/ask', async (req, res, next) => {
  try {
    const { documentId, documentIds, question, history } = req.body || {};
    const { ownerKey, isAuthenticated } = req.identity;

    const cleanQuestion = validateQuestionInput(question);
    const targetIds = Array.isArray(documentIds) && documentIds.length > 0 ? documentIds : [documentId];
    const { docIds, docNameMap, isMultiDoc, primaryTitle } = await requireOwnedReadyDocuments(
      targetIds,
      ownerKey
    );
    await assertCanAskQuestion(ownerKey);

    const groundedChunks = await retrieveContextChunksForQuestion({
      docIds,
      isMultiDoc,
      question: cleanQuestion,
    });

    const { answer, citations } = await generateGroundedAnswer({
      question: cleanQuestion,
      documentTitle: primaryTitle,
      docNameMap,
      chunks: groundedChunks,
      history,
    });

    const tasks = [incrementQuestionUsage(ownerKey)];
    if (!isMultiDoc) {
      tasks.push(
        persistConversationTurn({
          ownerKey,
          documentId: docIds[0],
          question: cleanQuestion,
          answer,
          citations,
          isAuthenticated,
        })
      );
    }
    await Promise.all(tasks);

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
 * Server-Sent Events (SSE) live token streaming RAG Q&A (single OR multi-PDF)
 */
router.post('/ask-stream', async (req, res, next) => {
  try {
    const { documentId, documentIds, question, history } = req.body || {};
    const { ownerKey, isAuthenticated } = req.identity;

    const cleanQuestion = validateQuestionInput(question);
    const targetIds = Array.isArray(documentIds) && documentIds.length > 0 ? documentIds : [documentId];
    const { docIds, docNameMap, isMultiDoc, primaryTitle } = await requireOwnedReadyDocuments(
      targetIds,
      ownerKey
    );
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
      const groundedChunks = await retrieveContextChunksForQuestion({
        docIds,
        isMultiDoc,
        question: cleanQuestion,
      });

      const { answer, citations } = await generateGroundedAnswerStream({
        question: cleanQuestion,
        documentTitle: primaryTitle,
        docNameMap,
        chunks: groundedChunks,
        history,
        onToken: (delta) => sendEvent({ type: 'token', text: delta }),
      });

      const tasks = [incrementQuestionUsage(ownerKey)];
      if (!isMultiDoc) {
        tasks.push(
          persistConversationTurn({
            ownerKey,
            documentId: docIds[0],
            question: cleanQuestion,
            answer,
            citations,
            isAuthenticated,
          })
        );
      }
      await Promise.all(tasks);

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

    const { docs } = await requireOwnedReadyDocuments([documentId], ownerKey);
    const doc = docs[0];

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
