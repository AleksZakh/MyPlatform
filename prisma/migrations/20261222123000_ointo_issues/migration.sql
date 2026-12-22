BEGIN;
SET LOCAL search_path = public;
-- CreateTable
CREATE TABLE "ointo_issues" (
    "id" SERIAL NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "issuedAt" TIMESTAMPTZ(3) NOT NULL,
    "dueDate" DATE,
    "actorId" INTEGER NOT NULL,
    "recipientId" INTEGER NOT NULL,
    "recipientName" TEXT NOT NULL,
    "locationId" INTEGER,
    "note" VARCHAR(1000),

    CONSTRAINT "ointo_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ointo_issue_assets" (
    "issueId" INTEGER NOT NULL,
    "assetId" INTEGER NOT NULL,
    "rootId" INTEGER NOT NULL,
    "beforeId" INTEGER NOT NULL,
    "afterId" INTEGER NOT NULL,
    "itemName" VARCHAR(512) NOT NULL,
    "equipmentCode" VARCHAR(255) NOT NULL,
    "inventoryNumber" VARCHAR(255),
    "serialNumber" VARCHAR(255),

    CONSTRAINT "ointo_issue_assets_pkey" PRIMARY KEY ("issueId","assetId")
);

-- CreateTable
CREATE TABLE "ointo_open_loans" (
    "assetId" INTEGER NOT NULL,
    "issueId" INTEGER NOT NULL,

    CONSTRAINT "ointo_open_loans_pkey" PRIMARY KEY ("assetId")
);

-- CreateTable
CREATE TABLE "ointo_issue_lots" (
    "issueId" INTEGER NOT NULL,
    "lotId" INTEGER NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "manual" BOOLEAN NOT NULL,

    CONSTRAINT "ointo_issue_lots_pkey" PRIMARY KEY ("issueId","lotId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ointo_issues_requestKey_key" ON "ointo_issues"("requestKey");

-- CreateIndex
CREATE INDEX "ointo_issues_recipientId_id_idx" ON "ointo_issues"("recipientId", "id");

-- CreateIndex
CREATE INDEX "ointo_issues_dueDate_id_idx" ON "ointo_issues"("dueDate", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_issue_assets_beforeId_key" ON "ointo_issue_assets"("beforeId");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_issue_assets_afterId_key" ON "ointo_issue_assets"("afterId");

-- CreateIndex
CREATE INDEX "ointo_issue_assets_assetId_issueId_idx" ON "ointo_issue_assets"("assetId", "issueId");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_open_loans_issueId_assetId_key" ON "ointo_open_loans"("issueId", "assetId");

-- CreateIndex
CREATE INDEX "ointo_issue_lots_lotId_idx" ON "ointo_issue_lots"("lotId");

-- AddForeignKey
ALTER TABLE "ointo_issues" ADD CONSTRAINT "ointo_issues_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_issues" ADD CONSTRAINT "ointo_issues_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_issues" ADD CONSTRAINT "ointo_issues_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "ointo_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_issue_assets" ADD CONSTRAINT "ointo_issue_assets_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "ointo_issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_issue_assets" ADD CONSTRAINT "ointo_issue_assets_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "ointo_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_issue_assets" ADD CONSTRAINT "ointo_issue_assets_rootId_fkey" FOREIGN KEY ("rootId") REFERENCES "ointo_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_issue_assets" ADD CONSTRAINT "ointo_issue_assets_beforeId_fkey" FOREIGN KEY ("beforeId") REFERENCES "ointo_asset_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_issue_assets" ADD CONSTRAINT "ointo_issue_assets_afterId_fkey" FOREIGN KEY ("afterId") REFERENCES "ointo_asset_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_open_loans" ADD CONSTRAINT "ointo_open_loans_issueId_assetId_fkey" FOREIGN KEY ("issueId", "assetId") REFERENCES "ointo_issue_assets"("issueId", "assetId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_issue_lots" ADD CONSTRAINT "ointo_issue_lots_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "ointo_issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_issue_lots" ADD CONSTRAINT "ointo_issue_lots_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "ointo_receipt_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE ointo_issues ADD CONSTRAINT oito_issue_kind CHECK (
  ("dueDate" IS NULL) <> ("locationId" IS NULL) AND
  ("dueDate" IS NULL OR "dueDate" >= ("issuedAt" AT TIME ZONE 'Europe/Moscow')::date)
);
ALTER TABLE ointo_issue_lots ADD CONSTRAINT oito_positive_issue CHECK (quantity > 0 AND quantity <> 'NaN');
CREATE TRIGGER oito_issue_history BEFORE UPDATE OR DELETE ON ointo_issues FOR EACH ROW EXECUTE FUNCTION oito_lock_posted();
CREATE TRIGGER oito_issue_equipment_history BEFORE UPDATE OR DELETE ON ointo_issue_assets FOR EACH ROW EXECUTE FUNCTION oito_lock_posted();
CREATE TRIGGER oito_issue_material_history BEFORE UPDATE OR DELETE ON ointo_issue_lots FOR EACH ROW EXECUTE FUNCTION oito_lock_posted();

CREATE FUNCTION oito_check_issue_line() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_TABLE_NAME='ointo_issue_assets' THEN
    IF NOT EXISTS (
      SELECT FROM ointo_issues i
      JOIN ointo_asset_assignments a ON a.id=NEW."beforeId"
      JOIN ointo_asset_assignments b ON b.id=NEW."afterId"
      WHERE i.id=NEW."issueId" AND i."dueDate" IS NOT NULL AND a."assetId"=NEW."assetId" AND b."assetId"=NEW."assetId"
        AND a."endedAt"=i."issuedAt" AND b."startedAt"=i."issuedAt" AND b."endedAt" IS NULL
        AND b."holderId"=i."recipientId" AND b."molId" IS NOT DISTINCT FROM a."molId"
        AND b."locationId" IS NOT DISTINCT FROM a."locationId"
    ) THEN RAISE EXCEPTION 'Invalid loan assignment' USING ERRCODE='23514'; END IF;
  ELSE
    IF NOT EXISTS (
      SELECT FROM ointo_issues i
      JOIN ointo_stock_balances s ON s."locationId"=i."locationId" AND s."lotId"=NEW."lotId"
      JOIN ointo_receipt_lines l ON l.id=s."lotId" JOIN ointo_units u ON u.id=l."unitId"
      WHERE i.id=NEW."issueId" AND i."dueDate" IS NULL AND l."lotNo" IS NOT NULL
        AND NEW.quantity=round(NEW.quantity,u."decimalPlaces") AND NEW.quantity<=l.quantity
    ) THEN RAISE EXCEPTION 'Invalid material issue' USING ERRCODE='23514'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oito_validate_issue_asset BEFORE INSERT ON ointo_issue_assets FOR EACH ROW EXECUTE FUNCTION oito_check_issue_line();
CREATE TRIGGER oito_validate_issue_lot BEFORE INSERT ON ointo_issue_lots FOR EACH ROW EXECUTE FUNCTION oito_check_issue_line();
COMMIT;
