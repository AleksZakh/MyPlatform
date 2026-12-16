-- RRD only. Keep legacy manufacturers and the links from the other modules intact.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='60s';
ALTER TABLE lab_review_counterparties
  ADD COLUMN "isLegacyCopy" boolean NOT NULL DEFAULT false,
  ADD COLUMN "isManufacturer" boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT IF EXISTS lab_review_counterparties_role_required_chk,
  ADD CONSTRAINT lab_review_counterparties_role_required_chk
    CHECK ("isSupplier" OR "isContractor" OR "isManufacturer");
UPDATE lab_review_counterparties SET "isManufacturer"=true WHERE "manufacturerId" IS NOT NULL;
-- Only exact, unambiguous names. Never replace an explicit previous mapping.
UPDATE lab_review_counterparties c SET "manufacturerId"=m.id,"isManufacturer"=true
FROM manufacturers m WHERE c.name=m.name AND c."manufacturerId" IS NULL
AND NOT EXISTS (SELECT 1 FROM lab_review_counterparties p WHERE p."manufacturerId"=m.id)
AND (m."deletedAt" IS NULL OR EXISTS (SELECT 1 FROM lab_reviewed_document_materials l WHERE l."manufacturerId"=m.id));
INSERT INTO lab_review_counterparties(name,"isActive","isSupplier","isContractor","isManufacturer","isLegacyCopy","manufacturerId","updatedAt")
SELECT m.name,m."deletedAt" IS NULL,false,false,true,true,m.id,now()
FROM manufacturers m
WHERE (m."deletedAt" IS NULL OR EXISTS(SELECT 1 FROM lab_reviewed_document_materials l WHERE l."manufacturerId"=m.id))
AND NOT EXISTS(SELECT 1 FROM lab_review_counterparties c WHERE c."manufacturerId"=m.id);
-- Switch line IDs in one transaction. Do not reinterpret any unmapped IDs.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM lab_reviewed_document_materials l LEFT JOIN lab_review_counterparties c
    ON c."manufacturerId"=l."manufacturerId" WHERE l."manufacturerId" IS NOT NULL AND c.id IS NULL)
 THEN RAISE EXCEPTION 'Unmapped RRD manufacturer'; END IF;
END $$;
ALTER TABLE lab_reviewed_document_materials DROP CONSTRAINT "lab_reviewed_document_materials_manufacturerId_fkey";
UPDATE lab_reviewed_document_materials l SET "manufacturerId"=o.id
FROM lab_review_counterparties o WHERE o."manufacturerId"=l."manufacturerId";
ALTER TABLE lab_reviewed_document_materials ADD CONSTRAINT "lab_reviewed_document_materials_manufacturerId_fkey"
 FOREIGN KEY ("manufacturerId") REFERENCES lab_review_counterparties(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE lab_reviewed_documents ADD COLUMN "sourceKey" text;
CREATE UNIQUE INDEX "rrd_source_key" ON lab_reviewed_documents("sourceKey");
CREATE TABLE rrd_org_aliases (
  alias text PRIMARY KEY, "organizationId" integer NOT NULL REFERENCES lab_review_counterparties(id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX rrd_alias_org ON rrd_org_aliases("organizationId");
-- Only explicit preferences live here. Editing or archiving a document changes the automatic list immediately.
CREATE TABLE rrd_object_preferences (
  "objectId" integer NOT NULL REFERENCES test_objects(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  "organizationId" integer NOT NULL REFERENCES lab_review_counterparties(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  role text NOT NULL CHECK (role IN ('suppliers','contractors','manufacturers')),
  hidden boolean NOT NULL DEFAULT false,
  PRIMARY KEY ("objectId",role,"organizationId")
);
CREATE INDEX rrd_pref_org ON rrd_object_preferences("organizationId");
CREATE INDEX rrd_active_parties ON lab_reviewed_documents("objectId","contractorId","supplierId",id) WHERE "archivedAt" IS NULL;
CREATE INDEX rrd_active_mix ON lab_reviewed_documents("supplierId","documentTypeId","objectId",id) WHERE "archivedAt" IS NULL;
CREATE INDEX rrd_active_card ON lab_reviewed_documents("objectId","incomingDate" DESC,id DESC) WHERE "archivedAt" IS NULL;
CREATE INDEX rrd_by_material ON lab_reviewed_document_materials("materialId","manufacturerId","documentId");
CREATE INDEX rrd_by_line ON lab_reviewed_document_materials("documentId","manufacturerId","materialId");
CREATE TABLE rrd_additional_objects (
  "documentId" integer NOT NULL REFERENCES lab_reviewed_documents(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  "objectId" integer NOT NULL REFERENCES test_objects(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  PRIMARY KEY ("documentId","objectId")
);
CREATE INDEX rrd_extra_object ON rrd_additional_objects("objectId","documentId");
CREATE TABLE rrd_secondary_manufacturers (
  "manufacturerId" integer PRIMARY KEY REFERENCES manufacturers(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  "organizationId" integer NOT NULL REFERENCES lab_review_counterparties(id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX rrd_secondary_org ON rrd_secondary_manufacturers("organizationId");
COMMIT;
