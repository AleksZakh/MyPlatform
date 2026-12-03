-- A skipped notification is not an SMTP acceptance. Keep separate terminal state.
ALTER TABLE "upts_notifications" ADD COLUMN "emailSkippedAt" TIMESTAMP(3);
