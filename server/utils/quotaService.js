import Document from '../models/Document.js';
import Chunk from '../models/Chunk.js';
import Conversation from '../models/Conversation.js';
import StudyArtifact from '../models/StudyArtifact.js';
import UsageLog from '../models/UsageLog.js';

export function getPortalLimits() {
  return {
    docsLimit: Math.max(1, Number(process.env.MAX_DOCS_PER_OWNER) || 15),
    dailyLimit: Math.max(1, Number(process.env.DAILY_CHAT_LIMIT) || 30),
    guestTtlDays: Math.max(1, Number(process.env.GUEST_TTL_DAYS) || 7),
  };
}

export function getGuestExpiryDate(isAuthenticated) {
  if (isAuthenticated) return null;
  const { guestTtlDays } = getPortalLimits();
  return new Date(Date.now() + guestTtlDays * 24 * 60 * 60 * 1000);
}

export function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

export async function getQuotaSummary(ownerKey) {
  const { docsLimit, dailyLimit } = getPortalLimits();
  const dateKey = getTodayKey();

  const [docsUsed, usage] = await Promise.all([
    Document.countDocuments({ ownerKey, status: { $in: ['processing', 'ready'] } }),
    UsageLog.findOne({ ownerKey, dateKey }).lean(),
  ]);

  return {
    docsUsed,
    docsLimit,
    questionsToday: usage?.questionCount || 0,
    dailyLimit,
  };
}

export async function assertCanAskQuestion(ownerKey) {
  const { dailyLimit } = getPortalLimits();
  const dateKey = getTodayKey();
  const usage = await UsageLog.findOne({ ownerKey, dateKey }).lean();

  if ((usage?.questionCount || 0) >= dailyLimit) {
    const err = new Error(
      `Daily limit of ${dailyLimit} questions reached. Your quota resets at midnight UTC.`
    );
    err.statusCode = 429;
    err.code = 'DAILY_QUOTA_EXCEEDED';
    throw err;
  }
}

export async function incrementQuestionUsage(ownerKey) {
  const dateKey = getTodayKey();
  const expiresAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);

  await UsageLog.findOneAndUpdate(
    { ownerKey, dateKey },
    {
      $inc: { questionCount: 1 },
      $setOnInsert: { expiresAt },
    },
    { upsert: true, new: true }
  );
}

/**
 * Migrates guest documents, chunks, conversations, and cached study artifacts
 * into an authenticated user's permanent library (deduplicating matching hashes).
 */
export async function claimGuestDataToUser(guestOwnerKey, userId) {
  if (!guestOwnerKey || !userId) return 0;

  const userOwnerKey = `user:${userId}`;
  const guestDocs = await Document.find({ ownerKey: guestOwnerKey, status: 'ready' });
  if (guestDocs.length === 0) return 0;

  let claimedCount = 0;

  for (const gDoc of guestDocs) {
    const existingDuplicate = gDoc.fileHash
      ? await Document.findOne({
          ownerKey: userOwnerKey,
          fileHash: gDoc.fileHash,
          status: 'ready',
        }).lean()
      : null;

    if (existingDuplicate) {
      // User already owns this exact PDF; remove redundant guest copy cleanly
      await Promise.allSettled([
        Chunk.deleteMany({ documentId: gDoc._id }),
        Conversation.deleteMany({ documentId: gDoc._id, ownerKey: guestOwnerKey }),
        StudyArtifact.deleteMany({ documentId: gDoc._id, ownerKey: guestOwnerKey }),
        Document.findByIdAndDelete(gDoc._id),
      ]);
      continue;
    }

    await Promise.all([
      Document.updateOne(
        { _id: gDoc._id },
        { $set: { ownerKey: userOwnerKey, expiresAt: null } }
      ),
      Chunk.updateMany(
        { documentId: gDoc._id },
        { $set: { ownerKey: userOwnerKey, expiresAt: null } }
      ),
      Conversation.updateMany(
        { documentId: gDoc._id, ownerKey: guestOwnerKey },
        { $set: { ownerKey: userOwnerKey, expiresAt: null } }
      ),
      StudyArtifact.updateMany(
        { documentId: gDoc._id, ownerKey: guestOwnerKey },
        { $set: { ownerKey: userOwnerKey, expiresAt: null } }
      ),
    ]);

    claimedCount++;
  }

  return claimedCount;
}
