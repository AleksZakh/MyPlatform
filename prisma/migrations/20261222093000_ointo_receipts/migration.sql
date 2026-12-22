BEGIN;
SET LOCAL search_path = public;
-- CreateTable
CREATE TABLE "ointo_receipts" (
    "id" SERIAL NOT NULL,
    "requestKey" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "receivedOn" DATE NOT NULL,
    "postedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "documentNo" VARCHAR(160),
    "supplier" VARCHAR(512),
    "note" VARCHAR(2000),
    "actorId" INTEGER NOT NULL,
    "locationId" INTEGER NOT NULL,
    "molId" INTEGER,
    "holderId" INTEGER,
    "departmentId" INTEGER,
    "orgDepartmentId" INTEGER,
    "territoryId" INTEGER,

    CONSTRAINT "ointo_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ointo_receipt_lines" (
    "id" SERIAL NOT NULL,
    "receiptId" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "catalogItemId" INTEGER NOT NULL,
    "unitId" INTEGER NOT NULL,
    "itemName" VARCHAR(512) NOT NULL,
    "symbol" VARCHAR(32) NOT NULL,
    "assetId" INTEGER,
    "equipmentCode" VARCHAR(255),
    "serialNumber" VARCHAR(255),
    "inventoryNumber" VARCHAR(255),
    "lotNo" VARCHAR(120),
    "quantity" DECIMAL(20,6) NOT NULL,
    "unitCost" DECIMAL(20,4),

    CONSTRAINT "ointo_receipt_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ointo_stock_balances" (
    "lotId" INTEGER NOT NULL,
    "locationId" INTEGER NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,

    CONSTRAINT "ointo_stock_balances_pkey" PRIMARY KEY ("lotId","locationId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ointo_receipts_requestKey_key" ON "ointo_receipts"("requestKey");

-- CreateIndex
CREATE INDEX "ointo_receipts_receivedOn_id_idx" ON "ointo_receipts"("receivedOn", "id");

-- CreateIndex
CREATE INDEX "ointo_receipts_locationId_receivedOn_idx" ON "ointo_receipts"("locationId", "receivedOn");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_receipt_lines_assetId_key" ON "ointo_receipt_lines"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_receipt_lines_lotNo_key" ON "ointo_receipt_lines"("lotNo");

-- CreateIndex
CREATE INDEX "ointo_receipt_lines_catalogItemId_id_idx" ON "ointo_receipt_lines"("catalogItemId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ointo_receipt_lines_receiptId_position_key" ON "ointo_receipt_lines"("receiptId", "position");

-- CreateIndex
CREATE INDEX "ointo_stock_balances_locationId_lotId_idx" ON "ointo_stock_balances"("locationId", "lotId");

-- AddForeignKey
ALTER TABLE "ointo_receipts" ADD CONSTRAINT "ointo_receipts_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_receipts" ADD CONSTRAINT "ointo_receipts_molId_fkey" FOREIGN KEY ("molId") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_receipts" ADD CONSTRAINT "ointo_receipts_holderId_fkey" FOREIGN KEY ("holderId") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_receipts" ADD CONSTRAINT "ointo_receipts_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "ointo_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_receipts" ADD CONSTRAINT "ointo_receipts_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_receipts" ADD CONSTRAINT "ointo_receipts_orgDepartmentId_fkey" FOREIGN KEY ("orgDepartmentId") REFERENCES "ointo_org_departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_receipts" ADD CONSTRAINT "ointo_receipts_territoryId_fkey" FOREIGN KEY ("territoryId") REFERENCES "ointo_territories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_receipt_lines" ADD CONSTRAINT "ointo_receipt_lines_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "ointo_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_receipt_lines" ADD CONSTRAINT "ointo_receipt_lines_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "ointo_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_receipt_lines" ADD CONSTRAINT "ointo_receipt_lines_catalogItemId_fkey" FOREIGN KEY ("catalogItemId") REFERENCES "ointo_catalog_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_receipt_lines" ADD CONSTRAINT "ointo_receipt_lines_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ointo_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_stock_balances" ADD CONSTRAINT "ointo_stock_balances_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "ointo_receipt_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ointo_stock_balances" ADD CONSTRAINT "ointo_stock_balances_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "ointo_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE ointo_receipt_lines ADD CONSTRAINT oito_valid_line CHECK (
  position > 0 AND quantity > 0 AND quantity <> 'NaN' AND
  ( "unitCost" IS NULL OR ("unitCost" >= 0 AND "unitCost" <> 'NaN')) AND
  (("assetId" IS NOT NULL AND "equipmentCode" IS NOT NULL AND quantity = 1 AND "lotNo" IS NULL)
   OR ("assetId" IS NULL AND "lotNo" IS NOT NULL AND length(btrim("lotNo"))>0 AND "inventoryNumber" IS NULL
       AND "equipmentCode" IS NULL AND "serialNumber" IS NULL)));
ALTER TABLE ointo_stock_balances ADD CONSTRAINT oito_available CHECK(quantity>=0 AND quantity <> 'NaN');

CREATE FUNCTION oito_lock_posted() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Posted receipts are immutable' USING ERRCODE='23514';
END $$;
CREATE TRIGGER oito_receipt_history BEFORE UPDATE OR DELETE ON ointo_receipts FOR EACH ROW EXECUTE FUNCTION oito_lock_posted();
CREATE TRIGGER oito_line_history BEFORE UPDATE OR DELETE ON ointo_receipt_lines FOR EACH ROW EXECUTE FUNCTION oito_lock_posted();

CREATE FUNCTION oito_line_validate() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM ointo_catalog_items c JOIN ointo_units u ON u.id=c."unitId"
    WHERE c.id=NEW."catalogItemId" AND c."unitId"=NEW."unitId" AND c."isActive" AND u."isActive"
      AND ((NEW."assetId" IS NULL AND c."trackingMode"='QUANTITY' AND round(NEW.quantity,u."decimalPlaces")=NEW.quantity)
      OR (NEW."assetId" IS NOT NULL AND c."trackingMode"='SERIAL' AND EXISTS (
          SELECT 1 FROM ointo_assets a WHERE a.id=NEW."assetId" AND a."catalogItemId"=c.id AND a."equipmentCode"=NEW."equipmentCode")))
    FOR SHARE OF c,u
  ) THEN RAISE EXCEPTION 'Receipt line mismatch' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oito_validate_receipt BEFORE INSERT ON ointo_receipt_lines FOR EACH ROW EXECUTE FUNCTION oito_line_validate();

CREATE FUNCTION oito_balance_validate() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM ointo_receipt_lines l JOIN ointo_units u ON u.id=l."unitId"
    WHERE l.id=NEW."lotId" AND l."lotNo" IS NOT NULL AND NEW.quantity<=l.quantity AND round(NEW.quantity,u."decimalPlaces")=NEW.quantity)
  THEN RAISE EXCEPTION 'Invalid balance' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oito_validate_balance BEFORE INSERT OR UPDATE ON ointo_stock_balances FOR EACH ROW EXECUTE FUNCTION oito_balance_validate();

CREATE FUNCTION oito_protect_lot_unit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_TABLE_NAME='ointo_units' THEN
    IF NEW."decimalPlaces" < OLD."decimalPlaces" AND EXISTS (SELECT 1 FROM ointo_receipt_lines WHERE "unitId"=OLD.id AND "lotNo" IS NOT NULL)
    THEN RAISE EXCEPTION 'Unit precision used by a lot' USING ERRCODE='23514'; END IF;
  ELSIF (NEW."trackingMode" IS DISTINCT FROM OLD."trackingMode" OR NEW."unitId"<>OLD."unitId") AND
    EXISTS (SELECT 1 FROM ointo_receipt_lines WHERE "catalogItemId"=OLD.id)
    THEN RAISE EXCEPTION 'Catalog item used by a receipt' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oito_lot_catalog BEFORE UPDATE OF "trackingMode","unitId" ON ointo_catalog_items FOR EACH ROW EXECUTE FUNCTION oito_protect_lot_unit();
CREATE TRIGGER oito_lot_unit BEFORE UPDATE OF "decimalPlaces" ON ointo_units FOR EACH ROW EXECUTE FUNCTION oito_protect_lot_unit();
COMMIT;
