import mongoose from 'mongoose';

const chunkSchema = new mongoose.Schema(
  {
    ownerKey: {
      type: String,
      required: true,
      index: true,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    text: {
      type: String,
      required: true,
    },
    pageNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    chunkIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    charCount: {
      type: Number,
      required: true,
      min: 1,
    },
    embedding: {
      type: [Number],
      required: true,
      select: false,
      validate: {
        validator: (vec) => Array.isArray(vec) && vec.length === 768,
        message: 'Embedding must contain exactly 768 dimensions.',
      },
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

chunkSchema.index({ documentId: 1, chunkIndex: 1 }, { unique: true });
chunkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Chunk = mongoose.model('Chunk', chunkSchema);

export default Chunk;
