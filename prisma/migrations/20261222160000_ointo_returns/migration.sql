BEGIN;
SET LOCAL search_path = public;
-- CreateTable
CREATE TABLE "ointo_loan_actions" (
    "id" SERIAL NOT NULL,
    "issueId" INTEGER NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "actorId" INTEGER NOT NULL,
    "postedAt" TIMESTAMPTZ(3) NOT NULL,
    "previousDueDate" DATE NOT NULL,
    "newDueDate" DATE,
    "reason" VARCHAR(1000),

    CONSTRAINT "ointo_loan_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ointo_returned_assets" (
    "issueId" INTEGER NOT NULL,
    "assetId" INTEGER NOT NULL,
    "actionId" INTEGER NOT NULL,
    "sourceId" INTEGER NOT NULL,
    "targetId" INTEGER NOT NULL,

    CONSTRAINT "ointo_returned_assets_pkey" PRIMARY KEY ("issueId","assetId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ointo_loan_actions_requestKey_key" ON "ointo_loan_actions"("requestKey");

-- CreateIndex
CREATE INDEX "ointo_loan_actions_issueId_newDueDate_idx" ON "ointo_loan_actions"("issueId", "newDueDate");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_loan_actions_issueId_id_key" ON "ointo_loan_actions"("issueId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_returned_assets_sourceId_key" ON "ointo_returned_assets"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_returned_assets_targetId_key" ON "ointo_returned_assets"("targetId");

-- CreateIndex
CREATE INDEX "ointo_returned_assets_actionId_idx" ON "ointo_returned_assets"("actionId");

-- AddForeignKey
ALTER TABLE "ointo_loan_actions" ADD CONSTRAINT "ointo_loan_actions_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "ointo_issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_loan_actions" ADD CONSTRAINT "ointo_loan_actions_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_returned_assets" ADD CONSTRAINT "ointo_returned_assets_issueId_assetId_fkey" FOREIGN KEY ("issueId", "assetId") REFERENCES "ointo_issue_assets"("issueId", "assetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_returned_assets" ADD CONSTRAINT "ointo_returned_assets_issueId_actionId_fkey" FOREIGN KEY ("issueId", "actionId") REFERENCES "ointo_loan_actions"("issueId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_returned_assets" ADD CONSTRAINT "ointo_returned_assets_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ointo_asset_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_returned_assets" ADD CONSTRAINT "ointo_returned_assets_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "ointo_asset_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE ointo_loan_actions ADD CONSTRAINT oito_extension_range CHECK (
  "newDueDate" IS NULL OR (
    "newDueDate" > "previousDueDate" AND "newDueDate" >= ("postedAt" AT TIME ZONE 'Europe/Moscow')::date
    AND NULLIF(btrim(reason),'') IS NOT NULL
  )
);
CREATE TRIGGER oito_loan_action_history BEFORE UPDATE OR DELETE ON ointo_loan_actions
  FOR EACH ROW EXECUTE FUNCTION oito_lock_posted();
CREATE TRIGGER oito_return_history BEFORE UPDATE OR DELETE ON ointo_returned_assets
  FOR EACH ROW EXECUTE FUNCTION oito_lock_posted();

CREATE FUNCTION oito_check_loan_action() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM ointo_issues i WHERE i.id=NEW."issueId"
    AND i."dueDate" IS NOT NULL AND i."issuedAt"<=NEW."postedAt"
    AND EXISTS (SELECT FROM ointo_open_loans o WHERE o."issueId"=i.id)
    AND NEW."previousDueDate"=coalesce((SELECT max(a."newDueDate") FROM ointo_loan_actions a WHERE a."issueId"=i.id),i."dueDate")
  ) THEN RAISE EXCEPTION 'Invalid loan action' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oito_loan_action_guard BEFORE INSERT ON ointo_loan_actions FOR EACH ROW EXECUTE FUNCTION oito_check_loan_action();

CREATE FUNCTION oito_check_return_assignment() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM ointo_loan_actions a JOIN ointo_issues i ON i.id=a."issueId"
    JOIN ointo_open_loans o ON o."issueId"=i.id AND o."assetId"=NEW."assetId"
    JOIN ointo_asset_assignments s ON s.id=NEW."sourceId" AND s."assetId"=o."assetId"
    JOIN ointo_asset_assignments t ON t.id=NEW."targetId" AND t."assetId"=o."assetId"
    WHERE a.id=NEW."actionId" AND a."issueId"=NEW."issueId" AND a."newDueDate" IS NULL
      AND s."holderId"=i."recipientId" AND s."endedAt"=a."postedAt" AND t."startedAt"=a."postedAt" AND t."endedAt" IS NULL
      AND (s."molId",s."locationId",s."departmentId",s."orgDepartmentId",s."territoryId",s."statusId") IS NOT DISTINCT FROM
          (t."molId",t."locationId",t."departmentId",t."orgDepartmentId",t."territoryId",t."statusId")
  ) THEN RAISE EXCEPTION 'Invalid return assignment' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oito_return_assignment_guard BEFORE INSERT ON ointo_returned_assets FOR EACH ROW EXECUTE FUNCTION oito_check_return_assignment();

CREATE FUNCTION oito_require_return() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM ointo_returned_assets r WHERE r."issueId"=OLD."issueId" AND r."assetId"=OLD."assetId")
  THEN RAISE EXCEPTION 'Loan requires a return' USING ERRCODE='23514'; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER oito_close_loan_guard BEFORE DELETE ON ointo_open_loans FOR EACH ROW EXECUTE FUNCTION oito_require_return();
COMMIT;
