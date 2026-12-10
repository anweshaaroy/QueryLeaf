import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import Document from '../models/Document.js';
import Chunk from '../models/Chunk.js';
import Conversation from '../models/Conversation.js';
import StudyArtifact from '../models/StudyArtifact.js';
import {
  extractPagesFromPdf,
  chunkPages,
  inferFolderTagFromFilename,
  PdfProcessingError,
} from '../utils/pdfProcessor.js';
import {
  generateEmbeddings,
  extractPdfPagesWithGeminiOcr,
} from '../utils/geminiService.js';
import {
  getGuestExpiryDate,
  getPortalLimits,
  getQuotaSummary,
} from '../utils/quotaService.js';

const router = express.Router();

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf';
    const isPdfExt = file.originalname?.toLowerCase().endsWith('.pdf');
    if (!isPdfMime && !isPdfExt) {
      return cb(new PdfProcessingError('Only PDF files (.pdf) are allowed.', 400, 'INVALID_FILE_TYPE'));
    }
    cb(null, true);
  },
});

function sanitizeFolderTag(tag, fallbackFileName) {
  if (typeof tag === 'string' && tag.trim().length > 0) {
    return tag.trim().slice(0, 32);
  }
  return inferFolderTagFromFilename(fallbackFileName);
}

/**
 * POST /api/documents/upload
 * Deduplicate -> quota check -> extract (w/ Gemini OCR fallback for scanned PDFs) -> chunk -> embed -> store
 */
router.post('/upload', upload.single('pdf'), async (req, res, next) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'MISSING_FILE',
        message: 'Please attach a PDF file under the "pdf" form field.',
      },
    });
  }

  const { ownerKey, isAuthenticated } = req.identity;
  const { docsLimit } = getPortalLimits();
  let docRecord = null;

  try {
    const fileHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

    const existingDuplicate = await Document.findOne({
      ownerKey,
      fileHash,
      status: 'ready',
    }).lean();

    if (existingDuplicate) {
      const quota = await getQuotaSummary(ownerKey);
      return res.status(200).json({
        success: true,
        duplicate: true,
        message: `"${existingDuplicate.fileName}" is already in your library.`,
        document: existingDuplicate,
        quota,
      });
    }

    const activeCount = await Document.countDocuments({
      ownerKey,
      status: { $in: ['processing', 'ready'] },
    });

    if (activeCount >= docsLimit) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'DOC_QUOTA_EXCEEDED',
          message: `You have reached the limit of ${docsLimit} PDFs. Delete an older PDF to upload a new one.`,
        },
      });
    }

    const expiresAt = getGuestExpiryDate(isAuthenticated);
    const folderTag = sanitizeFolderTag(req.body?.folderTag, req.file.originalname);

    docRecord = await Document.create({
      ownerKey,
      fileName: req.file.originalname,
      fileHash,
      fileSize: req.file.size,
      mimeType: req.file.mimetype || 'application/pdf',
      folderTag,
      status: 'processing',
      expiresAt,
    });

    let extracted = await extractPagesFromPdf(req.file.buffer);
    let ocrApplied = false;

    if (extracted.needsOcr) {
      extracted = await extractPdfPagesWithGeminiOcr(req.file.buffer, extracted.pageCount);
      ocrApplied = true;
    }

    const { pageCount, pages, previewText } = extracted;
    const chunks = chunkPages(pages);

    if (chunks.length === 0) {
      throw new PdfProcessingError(
        'No indexable text chunks could be created from this PDF.',
        422,
        'PDF_EMPTY_CHUNKS'
      );
    }

    const embeddings = await generateEmbeddings(
      chunks.map((c) => c.text),
      { taskType: 'RETRIEVAL_DOCUMENT' }
    );

    const chunkDocs = chunks.map((chunk, idx) => ({
      ownerKey,
      documentId: docRecord._id,
      text: chunk.text,
      pageNumber: chunk.pageNumber,
      chunkIndex: chunk.chunkIndex,
      charCount: chunk.charCount,
      embedding: embeddings[idx],
      expiresAt,
    }));

    await Chunk.insertMany(chunkDocs, { ordered: true });

    docRecord.pageCount = pageCount;
    docRecord.chunkCount = chunkDocs.length;
    docRecord.previewText = previewText;
    docRecord.ocrApplied = ocrApplied;
    docRecord.status = 'ready';
    await docRecord.save();

    const quota = await getQuotaSummary(ownerKey);

    return res.status(201).json({
      success: true,
      duplicate: false,
      document: docRecord,
      quota,
    });
  } catch (err) {
    if (docRecord?._id) {
      await Promise.allSettled([
        Chunk.deleteMany({ documentId: docRecord._id }),
        Document.findByIdAndDelete(docRecord._id),
      ]);
    }
    return next(err);
  }
});

/**
 * GET /api/documents
 * List uploaded PDFs belonging strictly to the current user/guest session
 */
router.get('/', async (req, res, next) => {
  try {
    const { ownerKey } = req.identity;
    const filter = { ownerKey };
    if (req.query.status && ['processing', 'ready', 'failed'].includes(req.query.status)) {
      filter.status = req.query.status;
    } else {
      filter.status = 'ready';
    }

    const [documents, quota] = await Promise.all([
      Document.find(filter).sort({ createdAt: -1 }).lean(),
      getQuotaSummary(ownerKey),
    ]);

    return res.status(200).json({
      success: true,
      count: documents.length,
      documents,
      quota,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/documents/:id/tag
 * Updates the course/folder tag for an owned PDF
 */
router.patch('/:id/tag', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { ownerKey } = req.identity;
    const rawTag = req.body?.folderTag;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_DOCUMENT_ID', message: 'Invalid document ID format.' },
      });
    }

    const cleanTag = typeof rawTag === 'string' && rawTag.trim() ? rawTag.trim().slice(0, 32) : 'General';

    const updated = await Document.findOneAndUpdate(
      { _id: id, ownerKey },
      { $set: { folderTag: cleanTag } },
      { new: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document not found.' },
      });
    }

    return res.status(200).json({
      success: true,
      document: updated,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/documents/:id/page/:pageNumber
 * Reconstructs page text from indexed chunks for the Split-Screen Page Viewer
 */
router.get('/:id/page/:pageNumber', async (req, res, next) => {
  try {
    const { id, pageNumber } = req.params;
    const { ownerKey } = req.identity;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_DOCUMENT_ID', message: 'Invalid document ID format.' },
      });
    }

    const doc = await Document.findOne({ _id: id, ownerKey, status: 'ready' }).lean();
    if (!doc) {
      return res.status(404).json({
        success: false,
        error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document not found.' },
      });
    }

    const pageNum = Math.min(Math.max(1, Number(pageNumber) || 1), Math.max(1, doc.pageCount || 1));

    const chunks = await Chunk.find({
      documentId: id,
      ownerKey,
      pageNumber: pageNum,
    })
      .sort({ chunkIndex: 1 })
      .select('text chunkIndex')
      .lean();

    return res.status(200).json({
      success: true,
      documentId: id,
      fileName: doc.fileName,
      pageNumber: pageNum,
      pageCount: doc.pageCount,
      ocrApplied: Boolean(doc.ocrApplied),
      chunks,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/documents/:id
 * Cascade delete owned Document, Chunk vectors, Conversation, and StudyArtifacts
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { ownerKey } = req.identity;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_DOCUMENT_ID',
          message: 'Invalid document ID format.',
        },
      });
    }

    const existing = await Document.findOne({ _id: id, ownerKey });
    if (!existing) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'DOCUMENT_NOT_FOUND',
          message: 'Document not found.',
        },
      });
    }

    const [chunkResult] = await Promise.all([
      Chunk.deleteMany({ documentId: id, ownerKey }),
      Conversation.deleteMany({ documentId: id, ownerKey }),
      StudyArtifact.deleteMany({ documentId: id, ownerKey }),
      Document.findByIdAndDelete(id),
    ]);

    const quota = await getQuotaSummary(ownerKey);

    return res.status(200).json({
      success: true,
      deletedDocumentId: id,
      deletedChunksCount: chunkResult.deletedCount || 0,
      quota,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
