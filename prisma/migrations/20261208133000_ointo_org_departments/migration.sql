-- Accounting-only organizational department; no changes to access-control tables.
BEGIN;
CREATE TABLE "ointo_org_departments" (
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
CREATE INDEX "ointo_org_departments_isActive_name_idx" ON "ointo_org_departments" ("isActive", "name");
CREATE UNIQUE INDEX "ointo_org_departments_normalized_name_uq" ON "ointo_org_departments" (lower(btrim("name")));
ALTER TABLE "ointo_asset_assignments" ADD COLUMN "orgDepartmentId" INTEGER;
ALTER TABLE "ointo_asset_assignments" ADD CONSTRAINT "ointo_asset_assignments_orgDepartmentId_fkey" FOREIGN KEY ("orgDepartmentId") REFERENCES "ointo_org_departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "ointo_asset_assignments_orgDepartmentId_idx" ON "ointo_asset_assignments" ("orgDepartmentId");
COMMIT;
