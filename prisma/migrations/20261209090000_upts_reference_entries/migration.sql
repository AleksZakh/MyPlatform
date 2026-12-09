CREATE TABLE "upts_reference_entries" (
 "id" SERIAL PRIMARY KEY, "kind" VARCHAR(50) NOT NULL, "name" VARCHAR(500) NOT NULL,
 "normalized" VARCHAR(500) NOT NULL, "parentId" INTEGER REFERENCES "upts_reference_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "active" BOOLEAN NOT NULL DEFAULT true, "version" INTEGER NOT NULL DEFAULT 1,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "upts_reference_shape" CHECK ((kind='ROAD' AND "parentId" IS NULL) OR (kind='LOCATION' AND "parentId" IS NOT NULL) OR kind NOT IN ('ROAD','LOCATION'))
);
CREATE UNIQUE INDEX "upts_reference_identity" ON "upts_reference_entries" (kind,COALESCE("parentId",0),normalized);
CREATE INDEX "upts_reference_entries_kind_parentId_active_idx" ON "upts_reference_entries" (kind,"parentId",active);
-- Seed once from non-deleted objects, including archived projects. Original object text is retained.
INSERT INTO "upts_reference_entries" (kind,name,normalized)
SELECT 'ROAD',min(name),lower(name) FROM (
 SELECT regexp_replace(btrim("objectDetails"->>'road'),'\s+',' ','g') name FROM upts_contracts WHERE "deletedAt" IS NULL
) s WHERE name<>'' AND length(name)<=500 GROUP BY lower(name);
INSERT INTO "upts_reference_entries" (kind,name,normalized,"parentId")
SELECT 'LOCATION',min(s.name),lower(s.name),r.id FROM (
 SELECT regexp_replace(btrim("objectDetails"->>'road'),'\s+',' ','g') road,
 regexp_replace(btrim("objectDetails"->>'address'),'\s+',' ','g') name FROM upts_contracts WHERE "deletedAt" IS NULL
) s JOIN "upts_reference_entries" r ON r.kind='ROAD' AND r.normalized=lower(s.road)
WHERE s.name<>'' AND length(s.name)<=500 GROUP BY r.id,lower(s.name);
