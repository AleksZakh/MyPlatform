BEGIN;
ALTER TABLE "upts_notifications" ADD COLUMN "readAt" TIMESTAMP(3);
-- Existing notifications predate the unread assignment feature; avoid marking the whole history as new.
UPDATE "upts_notifications" SET "readAt" = CURRENT_TIMESTAMP;
CREATE INDEX "upts_notifications_recipientId_readAt_idx" ON "upts_notifications"("recipientId", "readAt");
COMMIT;
