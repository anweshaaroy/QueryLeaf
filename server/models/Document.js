import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema(
  {
    ownerKey: {
      type: String,
      required: true,
      index: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
    },
    fileHash: {
      type: String,
      default: null,
      index: true,
    },
    fileSize: {
      type: Number,
      required: true,
      min: 1,
    },
    mimeType: {
      type: String,
      default: 'application/pdf',
    },
    pageCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    chunkCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['processing', 'ready', 'failed'],
      default: 'processing',
    },
    errorMessage: {
      type: String,
      default: null,
    },
    previewText: {
      type: String,
      default: '',
    },
    folderTag: {
      type: String,
      trim: true,
      maxlength: 32,
      default: 'General',
    },
    ocrApplied: {
      type: Boolean,
      default: false,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

documentSchema.index({ ownerKey: 1, createdAt: -1 });
documentSchema.index({ ownerKey: 1, folderTag: 1 });
documentSchema.index({ status: 1 });
documentSchema.index(
  { ownerKey: 1, fileHash: 1 },
  {
    unique: true,
    partialFilterExpression: { fileHash: { $type: 'string' }, status: 'ready' },
  }
);
documentSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Document = mongoose.model('Document', documentSchema);

export default Document;
