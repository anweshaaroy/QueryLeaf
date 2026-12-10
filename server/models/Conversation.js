import mongoose from 'mongoose';

const citationSubSchema = new mongoose.Schema(
  {
    documentId: { type: mongoose.Schema.Types.ObjectId },
    fileName: { type: String },
    pageNumber: { type: Number, required: true },
    chunkIndex: { type: Number },
    score: { type: Number },
    snippet: { type: String, required: true },
  },
  { _id: false }
);

const messageSubSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    citations: {
      type: [citationSubSchema],
      default: [],
    },
    isError: {
      type: Boolean,
      default: false,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const conversationSchema = new mongoose.Schema(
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
    },
    messages: {
      type: [messageSubSchema],
      default: [],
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

conversationSchema.index({ ownerKey: 1, documentId: 1 }, { unique: true });
conversationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Conversation = mongoose.model('Conversation', conversationSchema);

export default Conversation;
