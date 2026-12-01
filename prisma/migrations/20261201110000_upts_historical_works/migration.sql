CREATE TABLE "upts_historical_works" (
 "id" UUID NOT NULL PRIMARY KEY,
 "sourceId" UUID NOT NULL REFERENCES "upts_import_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "contractId" INTEGER NOT NULL REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "operationKey" VARCHAR(60) NOT NULL,
 "title" VARCHAR(250) NOT NULL,
 "historicalState" VARCHAR(40) NOT NULL CHECK ("historicalState" IN ('RESULT_RECORDED','COMPLETION_REPORTED','REVIEW_REQUIRED')),
 "reportedCompletionDate" DATE,
 "assigneeId" INTEGER REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "sourceHash" VARCHAR(64) NOT NULL,
 "evidenceHash" VARCHAR(64) NOT NULL,
 "recordHash" VARCHAR(64) NOT NULL,
 "importVersion" VARCHAR(40) NOT NULL,
 "snapshot" JSONB NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "createdBy" INTEGER NOT NULL REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "upts_historical_works_sourceId_operationKey_key" ON "upts_historical_works"("sourceId", "operationKey");
CREATE INDEX "upts_historical_works_contractId_operationKey_idx" ON "upts_historical_works"("contractId", "operationKey");
CREATE INDEX "upts_historical_works_assigneeId_idx" ON "upts_historical_works"("assigneeId");
CREATE INDEX "upts_historical_works_createdBy_idx" ON "upts_historical_works"("createdBy");
CREATE TABLE "upts_historical_work_resources" (
 "workId" UUID NOT NULL REFERENCES "upts_historical_works"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "resourceId" UUID NOT NULL REFERENCES "upts_document_resources"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 PRIMARY KEY ("workId", "resourceId")
);
CREATE INDEX "upts_historical_work_resources_resourceId_idx" ON "upts_historical_work_resources"("resourceId");
CREATE TABLE "upts_history_import_receipts" (
 "sourceId" UUID NOT NULL REFERENCES "upts_import_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "planHash" VARCHAR(64) NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "summary" JSONB NOT NULL,
 PRIMARY KEY ("sourceId", "planHash")
);
CREATE INDEX "upts_history_import_receipts_planHash_idx" ON "upts_history_import_receipts"("planHash");
