CREATE TABLE "upts_notification_email_batches" (
 "id" UUID PRIMARY KEY,
 "recipientId" INTEGER NOT NULL,
 "sentAt" TIMESTAMP(3),
 "attempts" INTEGER NOT NULL DEFAULT 0,
 "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "lockedUntil" TIMESTAMP(3),
 "lastError" VARCHAR(500),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "upts_notification_email_batches_nextAttemptAt_idx" ON "upts_notification_email_batches"("nextAttemptAt");
ALTER TABLE "upts_notifications" ADD COLUMN "emailBatchId" UUID;
CREATE INDEX "upts_notifications_emailBatchId_idx" ON "upts_notifications"("emailBatchId");
