-- OINTO v0.5: additive migration; no inventory records or grants are imported.
BEGIN;

CREATE TABLE "ointo_asset_types" (
  "id" SERIAL PRIMARY KEY,
  "code" VARCHAR(80) NOT NULL UNIQUE,
  "name" VARCHAR(512) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_.-]{0,79}$'),
  CHECK (btrim("name") <> ''),
  CHECK ("version" >= 1)
);
CREATE INDEX "ointo_asset_types_isActive_name_idx" ON "ointo_asset_types" ("isActive", "name");
CREATE UNIQUE INDEX "ointo_asset_types_normalized_name_uq" ON "ointo_asset_types" (lower(btrim("name")));

CREATE TABLE "ointo_units" (
  "id" SERIAL PRIMARY KEY,
  "code" VARCHAR(80) NOT NULL UNIQUE,
  "name" VARCHAR(512) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "symbol" VARCHAR(32) NOT NULL,
  "decimalPlaces" INTEGER NOT NULL DEFAULT 0,
  CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_.-]{0,79}$'),
  CHECK (btrim("name") <> ''),
  CHECK ("version" >= 1),
  CHECK ("decimalPlaces" BETWEEN 0 AND 6),
  CHECK (btrim("symbol") <> '')
);
CREATE INDEX "ointo_units_isActive_name_idx" ON "ointo_units" ("isActive", "name");
CREATE UNIQUE INDEX "ointo_units_normalized_name_uq" ON "ointo_units" (lower(btrim("name")));

CREATE TABLE "ointo_asset_statuses" (
  "id" SERIAL PRIMARY KEY,
  "code" VARCHAR(80) NOT NULL UNIQUE,
  "name" VARCHAR(512) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_.-]{0,79}$'),
  CHECK (btrim("name") <> ''),
  CHECK ("version" >= 1)
);
CREATE INDEX "ointo_asset_statuses_isActive_name_idx" ON "ointo_asset_statuses" ("isActive", "name");
CREATE UNIQUE INDEX "ointo_asset_statuses_normalized_name_uq" ON "ointo_asset_statuses" (lower(btrim("name")));

CREATE TABLE "ointo_territories" (
  "id" SERIAL PRIMARY KEY,
  "code" VARCHAR(80) NOT NULL UNIQUE,
  "name" VARCHAR(512) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_.-]{0,79}$'),
  CHECK (btrim("name") <> ''),
  CHECK ("version" >= 1)
);
CREATE INDEX "ointo_territories_isActive_name_idx" ON "ointo_territories" ("isActive", "name");
CREATE UNIQUE INDEX "ointo_territories_normalized_name_uq" ON "ointo_territories" (lower(btrim("name")));

CREATE TABLE "ointo_maintenance_types" (
  "id" SERIAL PRIMARY KEY,
  "code" VARCHAR(80) NOT NULL UNIQUE,
  "name" VARCHAR(512) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_.-]{0,79}$'),
  CHECK (btrim("name") <> ''),
  CHECK ("version" >= 1)
);
CREATE INDEX "ointo_maintenance_types_isActive_name_idx" ON "ointo_maintenance_types" ("isActive", "name");
CREATE UNIQUE INDEX "ointo_maintenance_types_normalized_name_uq" ON "ointo_maintenance_types" (lower(btrim("name")));

CREATE TABLE "ointo_locations" (
  "id" SERIAL PRIMARY KEY,
  "code" VARCHAR(80) NOT NULL UNIQUE,
  "name" VARCHAR(512) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "kind" VARCHAR(24) NOT NULL,
  "parentId" INTEGER,
  CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_.-]{0,79}$'),
  CHECK (btrim("name") <> ''),
  CHECK ("version" >= 1),
  CHECK ("kind" IN ('WAREHOUSE','BUILDING','ROOM','RACK','VEHICLE','OTHER')),
  CHECK ("parentId" IS NULL OR "parentId" <> "id"),
  FOREIGN KEY ("parentId") REFERENCES "ointo_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ointo_locations_isActive_name_idx" ON "ointo_locations" ("isActive", "name");
CREATE INDEX "ointo_locations_parentId_idx" ON "ointo_locations" ("parentId");

CREATE TABLE "ointo_catalog_items" (
  "id" SERIAL PRIMARY KEY,
  "code" VARCHAR(80) NOT NULL UNIQUE,
  "name" VARCHAR(512) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "shortName" VARCHAR(255),
  "typeId" INTEGER NOT NULL,
  "unitId" INTEGER NOT NULL,
  "trackingMode" VARCHAR(16) NOT NULL,
  "manufacturerId" INTEGER,
  "model" VARCHAR(255),
  CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_.-]{0,79}$'),
  CHECK (btrim("name") <> ''),
  CHECK ("version" >= 1),
  CHECK ("trackingMode" IN ('SERIAL','QUANTITY')),
  FOREIGN KEY ("typeId") REFERENCES "ointo_asset_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY ("unitId") REFERENCES "ointo_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY ("manufacturerId") REFERENCES "manufacturers"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ointo_catalog_items_isActive_name_idx" ON "ointo_catalog_items" ("isActive", "name");
CREATE INDEX "ointo_catalog_items_typeId_idx" ON "ointo_catalog_items" ("typeId");
CREATE INDEX "ointo_catalog_items_unitId_idx" ON "ointo_catalog_items" ("unitId");
CREATE INDEX "ointo_catalog_items_manufacturerId_idx" ON "ointo_catalog_items" ("manufacturerId");

-- Confirmed legacy labels; unknown / absent values are not dictionary records.
INSERT INTO "ointo_asset_types" ("code", "name") VALUES
('MEASURING','СИ'), ('AUXILIARY','Вспомогательное'), ('TESTING','Испытательное');
INSERT INTO "ointo_asset_statuses" ("code", "name") VALUES
('IN_USE','В эксплуатации'), ('REPAIR','В ремонте');
INSERT INTO "ointo_maintenance_types" ("code", "name") VALUES
('VERIFICATION','Поверка'), ('CALIBRATION','Калибровка'), ('ATTESTATION','Аттестация');
-- Starter units (proposal; additional units via UI).
INSERT INTO "ointo_units" ("code", "name", "symbol", "decimalPlaces") VALUES
('PCS','Штука','шт.',0), ('M','Метр','м',3), ('KG','Килограмм','кг',3), ('L','Литр','л',3), ('PACK','Упаковка','упак.',0);
INSERT INTO access_resources (key,name,description,type,"isActive","sortOrder","createdAt","updatedAt")
VALUES ('ointo.dictionaries','ОИНТО — справочники и номенклатура','Просмотр, создание, изменение и архивирование справочных данных ОИНТО.','FEATURE',true,901,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
ON CONFLICT (key) DO NOTHING;
COMMIT;
