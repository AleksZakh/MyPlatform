BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE rrd_historical_reviewers (
  id SERIAL PRIMARY KEY,
  source TEXT NOT NULL CHECK (length(btrim(source)) > 0),
  name TEXT NOT NULL CHECK (length(btrim(name)) > 0),
  "linkedUserId" INTEGER,
  CONSTRAINT "rrd_history_user_fk" FOREIGN KEY ("linkedUserId") REFERENCES app_users(id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "rrd_history_source_name" ON rrd_historical_reviewers(source,name);
CREATE INDEX "rrd_history_user_idx" ON rrd_historical_reviewers("linkedUserId");
ALTER TABLE lab_reviewed_documents
  ADD COLUMN "pendingReviewerId" INTEGER,
  ADD CONSTRAINT "rrd_pending_reviewer_fk" FOREIGN KEY ("pendingReviewerId") REFERENCES rrd_historical_reviewers(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT rrd_pending_import_only CHECK ("pendingReviewerId" IS NULL OR "sourceKey" IS NOT NULL);
CREATE INDEX "rrd_pending_reviewer_idx" ON lab_reviewed_documents("pendingReviewerId");
COMMIT;
