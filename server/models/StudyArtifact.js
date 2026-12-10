import mongoose from 'mongoose';

const studyArtifactSchema = new mongoose.Schema(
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
    mode: {
      type: String,
      enum: ['summary', 'flashcards', 'quiz'],
      required: true,
    },
    data: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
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

studyArtifactSchema.index({ ownerKey: 1, documentId: 1, mode: 1 }, { unique: true });
studyArtifactSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const StudyArtifact = mongoose.model('StudyArtifact', studyArtifactSchema);

export default StudyArtifact;
