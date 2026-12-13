import mongoose from 'mongoose';
import { GoogleGenAI, Type } from '@google/genai';
import Chunk from '../models/Chunk.js';

const EXPECTED_DIMENSIONS = 768;
const EMBED_BATCH_SIZE = 20;

export class GeminiServiceError extends Error {
  constructor(message, statusCode = 502, code = 'GEMINI_API_ERROR') {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

let cachedClient = null;
let cachedKey = null;

export function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured in server/.env.',
      503,
      'GEMINI_CONFIG_MISSING'
    );
  }

  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedKey = apiKey;
  }
  return cachedClient;
}

/**
 * Normalizes a vector to unit L2 length for accurate cosine similarity
 * when Matryoshka truncation (outputDimensionality: 768) is applied.
 */
export function l2Normalize(vector) {
  let sumSquares = 0;
  for (let i = 0; i < vector.length; i++) {
    sumSquares += vector[i] * vector[i];
  }
  const norm = Math.sqrt(sumSquares);
  if (!norm || !Number.isFinite(norm)) return vector;
  return vector.map((val) => val / norm);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableGeminiError(err) {
  const status = err?.status || err?.statusCode;
  return status === 429 || status === 503 || /rate|quota|temporar|unavailable|RESOURCE_EXHAUSTED/i.test(err?.message || '');
}

/**
 * Extracts a clean human-readable message and optional retryDelaySeconds from
 * raw @google/genai JSON error strings so raw RPC payloads never leak to the UI.
 */
export function parseGeminiErrorDetails(err, fallbackMessage = 'Gemini API request failed.') {
  const raw = typeof err?.message === 'string' ? err.message : '';
  let retrySeconds = null;
  let cleanMessage = raw || fallbackMessage;

  const retryMatch = raw.match(/retry in\s+([\d.]+)s/i) || raw.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (retryMatch) {
    retrySeconds = Math.ceil(Number(retryMatch[1]));
  }

  try {
    const jsonStart = raw.indexOf('{');
    if (jsonStart !== -1) {
      const parsed = JSON.parse(raw.slice(jsonStart));
      const innerMsg = parsed?.error?.message || parsed?.message;
      if (typeof innerMsg === 'string' && innerMsg.trim()) {
        cleanMessage = innerMsg.split('\n')[0].trim();
      }
      if (parsed?.error?.code === 429 || parsed?.error?.status === 'RESOURCE_EXHAUSTED') {
        const waitHint = retrySeconds ? ` Please wait ~${retrySeconds}s and try again.` : ' Please wait a moment and try again.';
        return {
          status: 429,
          retrySeconds,
          message: `Gemini API Free Tier rate limit reached (max 100 chunks/min).${waitHint}`,
        };
      }
      if (parsed?.error?.code === 503 || parsed?.error?.status === 'UNAVAILABLE') {
        return {
          status: 503,
          retrySeconds: null,
          message: 'Gemini AI is currently experiencing high demand. Please retry in a few seconds.',
        };
      }
    }
  } catch {
    // Fallback to regex cleaning below
  }

  if (err?.status === 503 || /UNAVAILABLE|high demand/i.test(raw)) {
    return {
      status: 503,
      retrySeconds: null,
      message: 'Gemini AI is currently experiencing high demand. Please retry in a few seconds.',
    };
  }

  if (err?.status === 429 || /RESOURCE_EXHAUSTED|quota exceeded/i.test(raw)) {
    const waitHint = retrySeconds ? ` Please wait ~${retrySeconds}s and try again.` : ' Please wait a moment and try again.';
    return {
      status: 429,
      retrySeconds,
      message: `Gemini API Free Tier rate limit reached.${waitHint}`,
    };
  }

  return {
    status: err?.status || err?.statusCode || 502,
    retrySeconds,
    message: cleanMessage.length > 220 ? `${cleanMessage.slice(0, 217)}...` : cleanMessage,
  };
}

async function embedBatchWithRetry(ai, model, batch, taskType, maxRetries = 2) {
  let attempt = 0;

  while (true) {
    try {
      const config = { taskType };
      // text-embedding-004 outputs 768 natively; newer models (e.g. gemini-embedding-001) use MRL
      if (model !== 'text-embedding-004') {
        config.outputDimensionality = EXPECTED_DIMENSIONS;
      }

      const response = await ai.models.embedContent({
        model,
        contents: batch,
        config,
      });

      const embeddings = response?.embeddings;
      if (!Array.isArray(embeddings) || embeddings.length !== batch.length) {
        throw new GeminiServiceError(
          'Unexpected embedding count returned by Gemini API.',
          502,
          'GEMINI_EMBEDDING_INVALID'
        );
      }

      return embeddings.map((item) => {
        const values = item?.values;
        if (!Array.isArray(values) || values.length !== EXPECTED_DIMENSIONS) {
          throw new GeminiServiceError(
            `Expected ${EXPECTED_DIMENSIONS}-dimensional vector, got ${values?.length ?? 0}.`,
            502,
            'GEMINI_DIMENSION_MISMATCH'
          );
        }
        return l2Normalize(values);
      });
    } catch (err) {
      if (err instanceof GeminiServiceError) throw err;

      const details = parseGeminiErrorDetails(err, 'Failed to generate embeddings via Gemini API.');
      if (isRetryableGeminiError(err) && attempt < maxRetries) {
        // Wait out short retry delays automatically (up to 25s); fail fast for longer blocks
        if (!details.retrySeconds || details.retrySeconds <= 25) {
          attempt++;
          const waitMs = details.retrySeconds
            ? (details.retrySeconds + 1) * 1000
            : 1200 * Math.pow(2, attempt - 1);
          await sleep(waitMs);
          continue;
        }
      }

      throw new GeminiServiceError(
        details.message,
        details.status === 429 ? 429 : 502,
        details.status === 429 ? 'GEMINI_RATE_LIMIT' : 'GEMINI_EMBEDDING_FAILED'
      );
    }
  }
}

/**
 * Generates normalized 768-dimension embeddings for an array of texts.
 */
export async function generateEmbeddings(texts, { taskType = 'RETRIEVAL_DOCUMENT' } = {}) {
  if (!Array.isArray(texts) || texts.length === 0) {
    return [];
  }

  const ai = getAiClient();
  const model = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';
  const allVectors = [];

  for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
    if (i > 0) await sleep(250);
    const batch = texts.slice(i, i + EMBED_BATCH_SIZE);
    const vectors = await embedBatchWithRetry(ai, model, batch, taskType);
    allVectors.push(...vectors);
  }

  return allVectors;
}

const DEFAULT_CHAT_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_CHAT_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'];

async function generateContentWithRetry(ai, params, maxRetries = 2) {
  const requestedModel = params.model || DEFAULT_CHAT_MODEL;
  const candidateModels = [
    requestedModel,
    ...FALLBACK_CHAT_MODELS.filter((m) => m !== requestedModel),
  ];

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const model = candidateModels[mIdx];
    let attempt = 0;

    while (true) {
      try {
        return await ai.models.generateContent({ ...params, model });
      } catch (err) {
        const status = err?.status || err?.statusCode;
        const msg = err?.message || '';
        const shouldSwitchModel =
          status === 404 ||
          status === 503 ||
          /no longer available|not found|deprecated|UNAVAILABLE|high demand/i.test(msg);

        if (shouldSwitchModel && mIdx < candidateModels.length - 1) {
          break; // Try next fallback model immediately
        }

        if (isRetryableGeminiError(err) && attempt < maxRetries) {
          attempt++;
          await sleep(800 * Math.pow(2, attempt - 1));
          continue;
        }

        const details = parseGeminiErrorDetails(err, 'Failed to generate response via Gemini API.');
        throw new GeminiServiceError(
          details.message,
          details.status === 429 ? 429 : 502,
          details.status === 429 ? 'GEMINI_RATE_LIMIT' : 'GEMINI_GENERATION_FAILED'
        );
      }
    }
  }
}

/**
 * Extracts text page-by-page from a scanned/image-only PDF using Gemini Multimodal OCR.
 */
export async function extractPdfPagesWithGeminiOcr(buffer, fallbackPageCount = 1) {
  const ai = getAiClient();
  const model = process.env.GEMINI_CHAT_MODEL || DEFAULT_CHAT_MODEL;

  const ocrSchema = {
    type: Type.OBJECT,
    properties: {
      pages: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            pageNumber: { type: Type.INTEGER },
            text: { type: Type.STRING },
          },
          required: ['pageNumber', 'text'],
        },
      },
    },
    required: ['pages'],
  };

  const response = await generateContentWithRetry(ai, {
    model,
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: buffer.toString('base64'),
            },
          },
          {
            text: 'Perform accurate OCR on every page of this PDF. Return clean extracted text per 1-indexed pageNumber without summarizing or skipping content.',
          },
        ],
      },
    ],
    config: {
      responseMimeType: 'application/json',
      responseSchema: ocrSchema,
      temperature: 0.1,
    },
  });

  let parsed;
  try {
    parsed = JSON.parse(response?.text?.trim() || '{}');
  } catch {
    parsed = {};
  }

  const pages = Array.isArray(parsed.pages)
    ? parsed.pages
        .map((p, idx) => ({
          pageNumber: Number(p.pageNumber) || idx + 1,
          text: String(p.text || '').trim(),
        }))
        .filter((p) => p.text.length > 0)
        .sort((a, b) => a.pageNumber - b.pageNumber)
    : [];

  const totalChars = pages.reduce((sum, p) => sum + p.text.replace(/\s+/g, '').length, 0);
  if (totalChars < 50) {
    throw new GeminiServiceError(
      'Unable to extract readable text from this scanned PDF even with AI OCR.',
      422,
      'PDF_OCR_EMPTY'
    );
  }

  return {
    pageCount: Math.max(fallbackPageCount, pages.length),
    pages,
    previewText: pages[0].text.slice(0, 300),
  };
}

/**
 * Queries MongoDB Atlas $vectorSearch on queryleaf.chunks scoped to one or multiple documentIds.
 */
export async function retrieveRelevantChunks(documentIds, queryVector, topK = 6) {
  const idArray = Array.isArray(documentIds) ? documentIds : [documentIds];
  const objectIds = idArray.map((id) => new mongoose.Types.ObjectId(id));
  const docFilter = objectIds.length === 1 ? objectIds[0] : { $in: objectIds };

  try {
    const results = await Chunk.aggregate([
      {
        $vectorSearch: {
          index: 'vector_index',
          path: 'embedding',
          queryVector,
          numCandidates: Math.max(topK * 10, 60),
          limit: topK,
          filter: { documentId: docFilter },
        },
      },
      {
        $project: {
          _id: 0,
          documentId: 1,
          text: 1,
          pageNumber: 1,
          chunkIndex: 1,
          score: { $meta: 'vectorSearchScore' },
        },
      },
    ]);

    return results;
  } catch (err) {
    throw new GeminiServiceError(
      `Vector search failed. Ensure MongoDB Atlas index "vector_index" on queryleaf.chunks indexes "embedding" (768 dims, cosine) and "documentId" (filter). Details: ${err.message}`,
      500,
      'VECTOR_SEARCH_FAILED'
    );
  }
}

/**
 * Filters retrieved vector chunks so pure noise is excluded while preserving
 * solid matches.
 */
export function selectGroundedChunks(chunks = []) {
  if (!Array.isArray(chunks) || chunks.length === 0) return [];

  const strongMatches = chunks.filter((c) => typeof c.score === 'number' && c.score >= 0.55);
  if (strongMatches.length >= 2) return strongMatches;

  const moderateMatches = chunks.filter((c) => typeof c.score === 'number' && c.score >= 0.45);
  if (moderateMatches.length > 0) return moderateMatches.slice(0, 4);

  return [];
}

/**
 * Shared builder for RAG prompt contents and formatted citation cards.
 */
function buildRagPromptPayload({
  question,
  documentTitle,
  docNameMap = {},
  chunks,
  history = [],
}) {
  const isMultiDoc = Object.keys(docNameMap).length > 1;

  const contextBlocks = chunks
    .map((chunk, idx) => {
      const scorePart =
        typeof chunk.score === 'number' ? ` | Relevance ${Math.round(chunk.score * 100)}%` : '';
      const docName = docNameMap[String(chunk.documentId)] || documentTitle;
      const filePart = isMultiDoc ? ` | File: ${docName}` : '';
      return `[Source ${idx + 1}${filePart} | Page ${chunk.pageNumber}${scorePart}]\n${chunk.text}`;
    })
    .join('\n\n---\n\n');

  const systemInstruction = [
    isMultiDoc
      ? `You are QueryLeaf, a multi-document PDF research assistant comparing and synthesizing across: ${Object.values(docNameMap).join(', ')}.`
      : `You are QueryLeaf, an academic and technical PDF research assistant answering questions about "${documentTitle}".`,
    'Rules you MUST follow strictly:',
    '1. Answer ONLY using facts explicitly present in the provided PDF source excerpts below. Do NOT use outside knowledge or invent facts.',
    isMultiDoc
      ? '2. Cite every factual claim inline using exact [Page X] notation (e.g., [Page 4]) ONLY from the Source headers above—never invent a page number. Keep each page in its own bracket like [Page 2] [Page 3], never [Page 2, 3]. Also mention the file name clearly when distinguishing across documents.'
      : '2. Cite every factual claim inline using ONLY exact [Page X] notation (e.g., [Page 4]) that appears in the Source headers above—never invent or cite a page number not present in those headers. Always keep each page in its own bracket like [Page 2] [Page 3], never [Page 2, 3]. Do NOT include the PDF filename inside citations or repeat "in <filename>.pdf" after citations.',
    '3. If the provided excerpts do not contain enough information to answer the question, state clearly that the document(s) do not mention or provide enough detail on that topic.',
    '4. Be clear, thorough, and well-structured using Markdown headings (###), bullet points, and bold key terms. For broad summary or document-structure questions, cover every section present in the excerpts in detail (overview, structure/methodology, key findings & numbers, limitations, and conclusions).',
  ].join('\n');

  const safeHistory = Array.isArray(history)
    ? history
        .filter(
          (m) =>
            m &&
            (m.role === 'user' || m.role === 'model') &&
            typeof m.content === 'string' &&
            m.content.trim().length > 0
        )
        .slice(-6)
        .map((m) => ({
          role: m.role,
          parts: [{ text: m.content.trim() }],
        }))
    : [];

  const currentTurn = {
    role: 'user',
    parts: [
      {
        text: `PDF Source Excerpts:\n\n${contextBlocks}\n\n---\n\nUser Question: ${question}`,
      },
    ],
  };

  const citations = chunks.map((chunk) => ({
    documentId: chunk.documentId ? String(chunk.documentId) : undefined,
    fileName: chunk.documentId ? docNameMap[String(chunk.documentId)] || documentTitle : documentTitle,
    pageNumber: chunk.pageNumber,
    chunkIndex: chunk.chunkIndex,
    score: Number((chunk.score ?? 0).toFixed(4)),
    snippet:
      chunk.text.length > 320 ? `${chunk.text.slice(0, 317).trimEnd()}...` : chunk.text,
  }));

  return {
    contents: [...safeHistory, currentTurn],
    config: { systemInstruction, temperature: 0.2 },
    citations,
  };
}

/**
 * Generates a grounded Markdown answer with inline [Page X] citations from retrieved PDF chunks.
 */
export async function generateGroundedAnswer({
  question,
  documentTitle,
  docNameMap,
  chunks,
  history = [],
}) {
  if (!chunks || chunks.length === 0) {
    return {
      answer:
        'I could not find relevant information in the selected PDF(s) to answer your question. Please try rephrasing or asking about topics covered in the document.',
      citations: [],
    };
  }

  const ai = getAiClient();
  const model = process.env.GEMINI_CHAT_MODEL || DEFAULT_CHAT_MODEL;
  const { contents, config, citations } = buildRagPromptPayload({
    question,
    documentTitle,
    docNameMap,
    chunks,
    history,
  });

  const response = await generateContentWithRetry(ai, { model, contents, config });

  const answerText =
    response?.text?.trim() ||
    'I could not generate an answer from the retrieved sections. Please try again.';

  return { answer: answerText, citations };
}

/**
 * Streams a grounded Markdown answer token-by-token via onToken(deltaText).
 * Returns the complete { answer, citations }.
 */
export async function generateGroundedAnswerStream({
  question,
  documentTitle,
  docNameMap,
  chunks,
  history = [],
  onToken,
}) {
  if (!chunks || chunks.length === 0) {
    const fallback =
      'I could not find relevant information in the selected PDF(s) to answer your question. Please try rephrasing or asking about topics covered in the document.';
    if (onToken) onToken(fallback);
    return { answer: fallback, citations: [] };
  }

  const ai = getAiClient();
  const requestedModel = process.env.GEMINI_CHAT_MODEL || DEFAULT_CHAT_MODEL;
  const candidateModels = [
    requestedModel,
    ...FALLBACK_CHAT_MODELS.filter((m) => m !== requestedModel),
  ];

  const { contents, config, citations } = buildRagPromptPayload({
    question,
    documentTitle,
    docNameMap,
    chunks,
    history,
  });

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const model = candidateModels[mIdx];
    let emittedAny = false;
    try {
      const stream = await ai.models.generateContentStream({ model, contents, config });
      let fullText = '';

      for await (const chunk of stream) {
        const delta = chunk?.text || '';
        if (delta) {
          emittedAny = true;
          fullText += delta;
          if (onToken) onToken(delta);
        }
      }

      const answer =
        fullText.trim() ||
        'I could not generate an answer from the retrieved sections. Please try again.';
      return { answer, citations };
    } catch (err) {
      const status = err?.status || err?.statusCode;
      const msg = err?.message || '';
      const shouldSwitchModel =
        !emittedAny &&
        (status === 404 ||
          status === 503 ||
          /no longer available|not found|deprecated|UNAVAILABLE|high demand/i.test(msg));

      if (shouldSwitchModel && mIdx < candidateModels.length - 1) {
        continue;
      }

      const details = parseGeminiErrorDetails(err, 'Failed to stream response via Gemini API.');
      throw new GeminiServiceError(
        details.message,
        details.status === 429 ? 429 : details.status === 503 ? 503 : 502,
        details.status === 429 ? 'GEMINI_RATE_LIMIT' : 'GEMINI_STREAM_FAILED'
      );
    }
  }
}

const STUDY_SCHEMAS = {
  summary: {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      overview: { type: Type.STRING },
      keyConcepts: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            heading: { type: Type.STRING },
            summary: { type: Type.STRING },
            pageNumber: { type: Type.INTEGER },
          },
          required: ['heading', 'summary', 'pageNumber'],
        },
      },
      takeaways: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
    },
    required: ['title', 'overview', 'keyConcepts', 'takeaways'],
  },
  flashcards: {
    type: Type.OBJECT,
    properties: {
      cards: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            front: { type: Type.STRING },
            back: { type: Type.STRING },
            pageNumber: { type: Type.INTEGER },
          },
          required: ['front', 'back', 'pageNumber'],
        },
      },
    },
    required: ['cards'],
  },
  quiz: {
    type: Type.OBJECT,
    properties: {
      questions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            question: { type: Type.STRING },
            options: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            correctIndex: { type: Type.INTEGER },
            explanation: { type: Type.STRING },
            pageNumber: { type: Type.INTEGER },
          },
          required: ['question', 'options', 'correctIndex', 'explanation', 'pageNumber'],
        },
      },
    },
    required: ['questions'],
  },
};

/**
 * Generates structured JSON study materials (summary, flashcards, or quiz)
 * grounded across representative chunks of the PDF.
 */
export async function generateStudyTools({
  mode,
  documentTitle,
  chunks,
  count,
}) {
  const schema = STUDY_SCHEMAS[mode];
  if (!schema) {
    throw new GeminiServiceError(`Unsupported study tool mode: ${mode}`, 400, 'INVALID_STUDY_MODE');
  }

  if (!chunks || chunks.length === 0) {
    throw new GeminiServiceError(
      'No indexed chunks found for this document.',
      404,
      'NO_CHUNKS_FOUND'
    );
  }

  const ai = getAiClient();
  const model = process.env.GEMINI_CHAT_MODEL || DEFAULT_CHAT_MODEL;

  const contextBlocks = chunks
    .map((c) => `[Page ${c.pageNumber}]\n${c.text}`)
    .join('\n\n---\n\n');

  const modePrompt =
    mode === 'summary'
      ? `Create a comprehensive, detailed whole-document study summary for "${documentTitle}". Write "overview" as 2-3 clear paragraphs (separated by blank lines) covering the core problem/objective, methodology/architecture, key quantitative results with exact numbers, and overall conclusions. Include 6-8 detailed "keyConcepts" spanning the entire document from start to finish (each 2-4 sentences with exact metrics/details where available and grounded with its accurate pageNumber), and 6-8 thorough "takeaways" covering findings, trade-offs, limitations, and future work/recommendations.`
      : mode === 'flashcards'
        ? `Create exactly ${count} high-value study flashcards for "${documentTitle}". Each card must have a clear question/prompt on "front", a concise accurate answer on "back", and the exact "pageNumber" where it appears.`
        : `Create exactly ${count} multiple-choice quiz questions for "${documentTitle}". Each question must have exactly 4 distinct options, a zero-based "correctIndex" (0 to 3), a clear "explanation", and the exact "pageNumber" reference.`;

  const response = await generateContentWithRetry(ai, {
    model,
    contents: `Document Excerpts:\n\n${contextBlocks}\n\n---\n\nTask: ${modePrompt}`,
    config: {
      systemInstruction:
        'You are QueryLeaf Study Engine. Generate structured study material strictly grounded in the provided document excerpts. Every pageNumber must match a [Page X] present in the excerpts. Output valid JSON matching the requested schema.',
      responseMimeType: 'application/json',
      responseSchema: schema,
      temperature: 0.3,
    },
  });

  const rawJson = response?.text?.trim();
  if (!rawJson) {
    throw new GeminiServiceError(
      'Gemini returned an empty response while generating study materials.',
      502,
      'GEMINI_EMPTY_JSON'
    );
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new GeminiServiceError(
      'Gemini returned malformed JSON for study materials.',
      502,
      'GEMINI_INVALID_JSON'
    );
  }

  // Normalize quiz bounds defensively
  if (mode === 'quiz' && Array.isArray(parsed.questions)) {
    parsed.questions = parsed.questions.map((q) => {
      const options = Array.isArray(q.options) ? q.options.slice(0, 4) : [];
      const maxIdx = Math.max(0, options.length - 1);
      const safeIdx =
        typeof q.correctIndex === 'number'
          ? Math.min(maxIdx, Math.max(0, Math.round(q.correctIndex)))
          : 0;
      return {
        ...q,
        options,
        correctIndex: safeIdx,
      };
    });
  }

  return parsed;
}
