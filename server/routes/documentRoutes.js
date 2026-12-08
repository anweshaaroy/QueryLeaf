import express from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import Document from '../models/Document.js';
import Chunk from '../models/Chunk.js';
import { extractPagesFromPdf, chunkPages, PdfProcessingError } from '../utils/pdfProcessor.js';
import { generateEmbeddings } from '../utils/geminiService.js';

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

/**
 * POST /api/documents/upload
 * Upload PDF -> extract per-page text -> overlap chunk -> 768-d embed -> store in Atlas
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

  let docRecord = null;

  try {
    docRecord = await Document.create({
      fileName: req.file.originalname,
      fileSize: req.file.size,
      mimeType: req.file.mimetype || 'application/pdf',
      status: 'processing',
    });

    const { pageCount, pages, previewText } = await extractPagesFromPdf(req.file.buffer);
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
      documentId: docRecord._id,
      text: chunk.text,
      pageNumber: chunk.pageNumber,
      chunkIndex: chunk.chunkIndex,
      charCount: chunk.charCount,
      embedding: embeddings[idx],
    }));

    await Chunk.insertMany(chunkDocs, { ordered: true });

    docRecord.pageCount = pageCount;
    docRecord.chunkCount = chunkDocs.length;
    docRecord.previewText = previewText;
    docRecord.status = 'ready';
    await docRecord.save();

    return res.status(201).json({
      success: true,
      document: docRecord,
    });
  } catch (err) {
    // Rollback any partial document or chunks so failed uploads never pollute vector search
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
 * List uploaded PDFs sorted newest first (optional ?status=ready filter)
 */
router.get('/', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status && ['processing', 'ready', 'failed'].includes(req.query.status)) {
      filter.status = req.query.status;
    } else {
      filter.status = 'ready';
    }

    const documents = await Document.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: documents.length,
      documents,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/documents/:id
 * Cascade delete Document and all matching Chunk vectors
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_DOCUMENT_ID',
          message: 'Invalid document ID format.',
        },
      });
    }

    const existing = await Document.findById(id);
    if (!existing) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'DOCUMENT_NOT_FOUND',
          message: 'Document not found.',
        },
      });
    }

    const chunkResult = await Chunk.deleteMany({ documentId: id });
    await Document.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      deletedDocumentId: id,
      deletedChunksCount: chunkResult.deletedCount || 0,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
