import { GoogleGenAI } from '@google/genai';

const EXPECTED_DIMENSIONS = 768;
const EMBED_BATCH_SIZE = 25;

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

async function embedBatchWithRetry(ai, model, batch, taskType, maxRetries = 3) {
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

      const status = err?.status || err?.statusCode;
      const isRetryable = status === 429 || status === 503 || /rate|quota|temporar/i.test(err?.message || '');

      if (isRetryable && attempt < maxRetries) {
        attempt++;
        await sleep(800 * Math.pow(2, attempt - 1));
        continue;
      }

      throw new GeminiServiceError(
        err?.message || 'Failed to generate embeddings via Gemini API.',
        status === 429 ? 429 : 502,
        'GEMINI_EMBEDDING_FAILED'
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
    const batch = texts.slice(i, i + EMBED_BATCH_SIZE);
    const vectors = await embedBatchWithRetry(ai, model, batch, taskType);
    allVectors.push(...vectors);
  }

  return allVectors;
}
