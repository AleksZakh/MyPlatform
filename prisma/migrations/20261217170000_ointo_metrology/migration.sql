-- Space ОИТО v0.6f.2. Structure only. No extension or data import.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = public, pg_catalog;

-- CreateTable
CREATE TABLE "ointo_maintenance_schedules" (
    "id" SERIAL NOT NULL,
    "assetId" INTEGER NOT NULL,
    "typeId" INTEGER NOT NULL,
    "intervalMonths" INTEGER,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "initialDueDate" DATE,
    "isSuspended" BOOLEAN NOT NULL DEFAULT false,
    "suspensionReason" TEXT,
    "note" TEXT,
    "authorUserId" INTEGER,
    "importRunId" UUID,
    "sourceKey" VARCHAR(255),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ointo_maintenance_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ointo_maintenance_records" (
    "id" SERIAL NOT NULL,
    "scheduleId" INTEGER NOT NULL,
    "assetId" INTEGER NOT NULL,
    "performedDate" DATE NOT NULL,
    "referenceNumber" TEXT,
    "organization" TEXT,
    "result" TEXT,
    "validUntil" DATE,
    "nextDueDate" DATE,
    "note" TEXT,
    "authorUserId" INTEGER,
    "importRunId" UUID,
    "sourceKey" VARCHAR(255),
    "supersedesId" INTEGER,
    "correctionReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ointo_maintenance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ointo_maintenance_documents" (
    "recordId" INTEGER NOT NULL,
    "attachmentId" INTEGER NOT NULL,
    "assetId" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ointo_maintenance_documents_pkey" PRIMARY KEY ("recordId","attachmentId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ointo_maintenance_schedules_sourceKey_key" ON "ointo_maintenance_schedules"("sourceKey");

-- CreateIndex
CREATE INDEX "ointo_maintenance_schedules_assetId_typeId_effectiveFrom_idx" ON "ointo_maintenance_schedules"("assetId", "typeId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "ointo_maintenance_schedules_typeId_effectiveTo_idx" ON "ointo_maintenance_schedules"("typeId", "effectiveTo");

-- CreateIndex
CREATE INDEX "ointo_maintenance_schedules_initialDueDate_idx" ON "ointo_maintenance_schedules"("initialDueDate");

-- CreateIndex
CREATE INDEX "ointo_maintenance_schedules_authorUserId_idx" ON "ointo_maintenance_schedules"("authorUserId");

-- CreateIndex
CREATE INDEX "ointo_maintenance_schedules_importRunId_idx" ON "ointo_maintenance_schedules"("importRunId");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_ms_id_asset_uq" ON "ointo_maintenance_schedules"("id", "assetId");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_maintenance_records_sourceKey_key" ON "ointo_maintenance_records"("sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_maintenance_records_supersedesId_key" ON "ointo_maintenance_records"("supersedesId");

-- CreateIndex
CREATE INDEX "ointo_maintenance_records_scheduleId_performedDate_id_idx" ON "ointo_maintenance_records"("scheduleId", "performedDate", "id");

-- CreateIndex
CREATE INDEX "ointo_maintenance_records_assetId_performedDate_idx" ON "ointo_maintenance_records"("assetId", "performedDate");

-- CreateIndex
CREATE INDEX "ointo_maintenance_records_nextDueDate_idx" ON "ointo_maintenance_records"("nextDueDate");

-- CreateIndex
CREATE INDEX "ointo_maintenance_records_authorUserId_idx" ON "ointo_maintenance_records"("authorUserId");

-- CreateIndex
CREATE INDEX "ointo_maintenance_records_importRunId_idx" ON "ointo_maintenance_records"("importRunId");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_mr_id_asset_uq" ON "ointo_maintenance_records"("id", "assetId");

-- CreateIndex
CREATE INDEX "ointo_maintenance_documents_attachmentId_assetId_idx" ON "ointo_maintenance_documents"("attachmentId", "assetId");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_attachment_id_asset_uq" ON "ointo_asset_attachments"("id", "assetId");

-- AddForeignKey
ALTER TABLE "ointo_maintenance_schedules" ADD CONSTRAINT "ointo_maintenance_schedules_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "ointo_assets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ointo_maintenance_schedules" ADD CONSTRAINT "ointo_maintenance_schedules_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "ointo_maintenance_types"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ointo_maintenance_schedules" ADD CONSTRAINT "ointo_maintenance_schedules_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ointo_maintenance_records" ADD CONSTRAINT "ointo_maintenance_records_scheduleId_assetId_fkey" FOREIGN KEY ("scheduleId", "assetId") REFERENCES "ointo_maintenance_schedules"("id", "assetId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ointo_maintenance_records" ADD CONSTRAINT "ointo_maintenance_records_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ointo_maintenance_records" ADD CONSTRAINT "ointo_maintenance_records_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "ointo_maintenance_records"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ointo_maintenance_documents" ADD CONSTRAINT "ointo_maintenance_documents_recordId_assetId_fkey" FOREIGN KEY ("recordId", "assetId") REFERENCES "ointo_maintenance_records"("id", "assetId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ointo_maintenance_documents" ADD CONSTRAINT "ointo_maintenance_documents_attachmentId_assetId_fkey" FOREIGN KEY ("attachmentId", "assetId") REFERENCES "ointo_asset_attachments"("id", "assetId") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Single point ranges use built-in range GiST classes, without btree_gist.
ALTER TABLE ointo_maintenance_schedules
  ADD CONSTRAINT oito_ms_dates CHECK ("effectiveTo" IS NULL OR "effectiveTo" > "effectiveFrom"),
  ADD CONSTRAINT oito_ms_interval CHECK ("intervalMonths" IS NULL OR "intervalMonths" > 0),
  ADD CONSTRAINT oito_ms_version CHECK (version > 0),
  ADD CONSTRAINT oito_ms_suspension CHECK (
    ("isSuspended" AND COALESCE(btrim("suspensionReason"),'') <> '') OR
    (NOT "isSuspended" AND "suspensionReason" IS NULL)),
  ADD CONSTRAINT oito_ms_origin CHECK (
    ("authorUserId" IS NOT NULL AND "importRunId" IS NULL AND "sourceKey" IS NULL) OR
    ("importRunId" IS NOT NULL AND COALESCE(btrim("sourceKey"),'') <> '')),
  ADD CONSTRAINT oito_ms_no_overlap EXCLUDE USING gist (
    int8range("assetId"::bigint,"assetId"::bigint,'[]') WITH &&,
    int8range("typeId"::bigint,"typeId"::bigint,'[]') WITH &&,
    daterange("effectiveFrom","effectiveTo",'[)') WITH &&
  );

ALTER TABLE ointo_maintenance_records
  ADD CONSTRAINT oito_mr_due CHECK ("nextDueDate" IS NULL OR "nextDueDate" > "performedDate"),
  ADD CONSTRAINT oito_mr_valid CHECK ("validUntil" IS NULL OR "validUntil" >= "performedDate"),
  ADD CONSTRAINT oito_mr_origin CHECK (
    ("authorUserId" IS NOT NULL AND "importRunId" IS NULL AND "sourceKey" IS NULL) OR
    ("importRunId" IS NOT NULL AND COALESCE(btrim("sourceKey"),'') <> '')),
  ADD CONSTRAINT oito_mr_correction CHECK (
    ("supersedesId" IS NULL AND "correctionReason" IS NULL) OR
    ("supersedesId" IS NOT NULL AND "supersedesId" <> id AND COALESCE(btrim("correctionReason"),'') <> ''));

-- A period may be closed once. Never shorten it past a recorded operation.
CREATE FUNCTION public.oito_ms_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'OITO_SCHEDULE_HISTORY' USING ERRCODE='23514';
  END IF;
  IF (to_jsonb(NEW) - 'version' - 'effectiveTo') IS DISTINCT FROM
     (to_jsonb(OLD) - 'version' - 'effectiveTo') THEN
    RAISE EXCEPTION 'OITO_CREATE_NEW_PERIOD' USING ERRCODE='23514';
  END IF;
  IF NEW."effectiveTo" IS DISTINCT FROM OLD."effectiveTo" THEN
    IF OLD."effectiveTo" IS NOT NULL OR EXISTS (
      SELECT 1 FROM public.ointo_maintenance_records
      WHERE "scheduleId" = OLD.id AND "performedDate" >= NEW."effectiveTo"
    ) THEN
      RAISE EXCEPTION 'OITO_INVALID_PERIOD_END' USING ERRCODE='23514';
    END IF;
  END IF;
  NEW.version := OLD.version + 1;
  RETURN NEW;
END;
$$;
CREATE TRIGGER oito_ms_protect BEFORE UPDATE OR DELETE ON ointo_maintenance_schedules
  FOR EACH ROW EXECUTE FUNCTION public.oito_ms_guard();

-- An inserted event locks and versions its period, serializing with concurrent closure.
CREATE FUNCTION public.oito_mr_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'OITO_RECORD_APPEND_ONLY' USING ERRCODE='23514';
  END IF;
  IF NEW."supersedesId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.ointo_maintenance_records
      WHERE id = NEW."supersedesId" AND "scheduleId" = NEW."scheduleId"
        AND "assetId" = NEW."assetId"
  ) THEN
    RAISE EXCEPTION 'OITO_CORRECTION_SCOPE' USING ERRCODE='23514';
  END IF;
  UPDATE public.ointo_maintenance_schedules SET version = version + 1
    WHERE id = NEW."scheduleId" AND "assetId" = NEW."assetId"
      AND NOT "isSuspended" AND "effectiveFrom" <= NEW."performedDate"
      AND ("effectiveTo" IS NULL OR NEW."performedDate" < "effectiveTo");
  IF NOT FOUND THEN
    RAISE EXCEPTION 'OITO_EVENT_OUTSIDE_ACTIVE_PERIOD' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER oito_mr_protect BEFORE INSERT OR UPDATE OR DELETE ON ointo_maintenance_records
  FOR EACH ROW EXECUTE FUNCTION public.oito_mr_guard();
COMMIT;
