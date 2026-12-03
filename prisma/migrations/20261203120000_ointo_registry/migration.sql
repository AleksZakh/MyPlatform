-- OINTO v0.6a. Additive only. No imported equipment, no grants.
BEGIN;
CREATE TABLE "ointo_accounting_assets" (
  "id" SERIAL PRIMARY KEY,
  "inventoryNumber" VARCHAR(255) NOT NULL UNIQUE,
  "initialCost" DECIMAL(18,2), "accountingDate" DATE,
  "category" VARCHAR(16), "leased" BOOLEAN,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (btrim("inventoryNumber") <> '' AND lower(btrim("inventoryNumber")) NOT IN ('-','—','б/н','бн','нет данных','(не установлено)')),
  CHECK ("initialCost" IS NULL OR ("initialCost" >= 0 AND "initialCost"::text <> 'NaN')),
  CHECK ("category" IS NULL OR "category" IN ('OS','TMC'))
);
CREATE UNIQUE INDEX "ointo_accounting_assets_number_normalized_uq" ON "ointo_accounting_assets" (lower(btrim("inventoryNumber")));
CREATE TABLE "ointo_assets" (
  "id" SERIAL PRIMARY KEY, "equipmentCode" VARCHAR(255) NOT NULL UNIQUE,
  "legacyId" VARCHAR(100) UNIQUE,
  "catalogItemId" INTEGER NOT NULL REFERENCES "ointo_catalog_items"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "accountingAssetId" INTEGER REFERENCES "ointo_accounting_assets"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "serialNumber" VARCHAR(255), "note" TEXT, "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (btrim("equipmentCode") <> ''), CHECK ("version" > 0)
);
CREATE UNIQUE INDEX "ointo_assets_code_normalized_uq" ON "ointo_assets" (lower(btrim("equipmentCode")));
CREATE INDEX "ointo_assets_catalogItemId_idx" ON "ointo_assets" ("catalogItemId");
CREATE INDEX "ointo_assets_accountingAssetId_idx" ON "ointo_assets" ("accountingAssetId");
CREATE TABLE "ointo_asset_assignments" (
  "id" SERIAL PRIMARY KEY,
  "assetId" INTEGER NOT NULL REFERENCES "ointo_assets"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "molId" INTEGER REFERENCES "app_users"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "holderId" INTEGER REFERENCES "app_users"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "departmentId" INTEGER REFERENCES "departments"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "territoryId" INTEGER REFERENCES "ointo_territories"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "locationId" INTEGER REFERENCES "ointo_locations"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "statusId" INTEGER REFERENCES "ointo_asset_statuses"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "endedAt" TIMESTAMPTZ(3),
  CHECK ("endedAt" IS NULL OR "endedAt" > "startedAt")
);
CREATE UNIQUE INDEX "ointo_assignment_current_uq" ON "ointo_asset_assignments" ("assetId") WHERE "endedAt" IS NULL;
CREATE INDEX "ointo_asset_assignments_assetId_endedAt_idx" ON "ointo_asset_assignments" ("assetId", "endedAt");
CREATE INDEX "ointo_asset_assignments_molId_idx" ON "ointo_asset_assignments" ("molId");
CREATE INDEX "ointo_asset_assignments_holderId_idx" ON "ointo_asset_assignments" ("holderId");
CREATE INDEX "ointo_asset_assignments_departmentId_idx" ON "ointo_asset_assignments" ("departmentId");
CREATE INDEX "ointo_asset_assignments_territoryId_idx" ON "ointo_asset_assignments" ("territoryId");
CREATE INDEX "ointo_asset_assignments_locationId_idx" ON "ointo_asset_assignments" ("locationId");
CREATE INDEX "ointo_asset_assignments_statusId_idx" ON "ointo_asset_assignments" ("statusId");
CREATE TABLE "ointo_asset_compositions" (
  "id" SERIAL PRIMARY KEY,
  "parentId" INTEGER NOT NULL REFERENCES "ointo_assets"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "childId" INTEGER NOT NULL REFERENCES "ointo_assets"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "endedAt" TIMESTAMPTZ(3),
  CHECK ("parentId" <> "childId"), CHECK ("endedAt" IS NULL OR "endedAt" > "startedAt")
);
CREATE UNIQUE INDEX "ointo_composition_current_child_uq" ON "ointo_asset_compositions" ("childId") WHERE "endedAt" IS NULL;
CREATE INDEX "ointo_asset_compositions_parentId_endedAt_idx" ON "ointo_asset_compositions" ("parentId", "endedAt");
CREATE INDEX "ointo_asset_compositions_childId_endedAt_idx" ON "ointo_asset_compositions" ("childId", "endedAt");
-- Defense in depth: service acquires same lock before changing registry data.
CREATE FUNCTION ointo_check_composition_cycle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(17542206::bigint);
  IF NEW."endedAt" IS NULL AND EXISTS (
    WITH RECURSIVE ancestors(id) AS (
      SELECT NEW."parentId"
      UNION
      SELECT c."parentId" FROM "ointo_asset_compositions" c JOIN ancestors a ON c."childId" = a.id
      WHERE c."endedAt" IS NULL AND c.id IS DISTINCT FROM NEW.id
    ) SELECT 1 FROM ancestors WHERE id = NEW."childId"
  ) THEN RAISE EXCEPTION 'OINTO: cyclic composition' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ointo_composition_cycle BEFORE INSERT OR UPDATE OF "parentId", "childId", "endedAt" ON "ointo_asset_compositions" FOR EACH ROW EXECUTE FUNCTION ointo_check_composition_cycle();
INSERT INTO access_resources (key,name,description,type,"isActive","sortOrder","createdAt","updatedAt")
VALUES ('ointo.registry','ОИНТО — реестр оборудования','Просмотр оборудования всей компании, регистрация экземпляров и редактирование характеристик.','FEATURE',true,902,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
ON CONFLICT (key) DO NOTHING;
COMMIT;
