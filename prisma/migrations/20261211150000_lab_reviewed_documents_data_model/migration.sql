-- Space RRD v0.2. Additive migration: no existing rows or table definitions are modified.

BEGIN;

CREATE TYPE "LabReviewStatus" AS ENUM ('RECOMMENDED', 'NOT_RECOMMENDED');

CREATE TYPE "LabReviewAttachmentKind" AS ENUM ('PDF', 'LINK');

CREATE TABLE "lab_review_contracts" (
  "id" SERIAL NOT NULL,
  "number" TEXT NOT NULL,
  "title" TEXT,
  "externalSource" TEXT,
  "externalKey" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "lab_review_contracts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lab_review_contracts_number_key" UNIQUE ("number"),
  CONSTRAINT "lab_review_contracts_externalSource_externalKey_key" UNIQUE ("externalSource", "externalKey"),
  CONSTRAINT "lab_review_contracts_number_not_blank_chk" CHECK (btrim("number") <> ''),
  CONSTRAINT "lab_review_contracts_external_pair_chk" CHECK (("externalSource" IS NULL) = ("externalKey" IS NULL))
);

CREATE TABLE "lab_review_contract_objects" (
  "contractId" INTEGER NOT NULL,
  "objectId" INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lab_review_contract_objects_pkey" PRIMARY KEY ("contractId", "objectId")
);

CREATE INDEX "lab_review_contract_objects_objectId_idx" ON "lab_review_contract_objects" ("objectId");

CREATE TABLE "lab_review_counterparties" (
  "id" SERIAL NOT NULL,
  "name" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  "isSupplier" BOOLEAN NOT NULL DEFAULT false,
  "isContractor" BOOLEAN NOT NULL DEFAULT false,
  "manufacturerId" INTEGER,
  CONSTRAINT "lab_review_counterparties_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lab_review_counterparties_name_key" UNIQUE ("name"),
  CONSTRAINT "lab_review_counterparties_manufacturerId_key" UNIQUE ("manufacturerId"),
  CONSTRAINT "lab_review_counterparties_name_not_blank_chk" CHECK (btrim("name") <> ''),
  CONSTRAINT "lab_review_counterparties_role_required_chk" CHECK ("isSupplier" OR "isContractor")
);

CREATE TABLE "lab_review_construction_layers" (
  "id" SERIAL NOT NULL,
  "name" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "lab_review_construction_layers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lab_review_construction_layers_name_key" UNIQUE ("name"),
  CONSTRAINT "lab_review_construction_layers_name_not_blank_chk" CHECK (btrim("name") <> '')
);

CREATE TABLE "lab_review_document_types" (
  "id" SERIAL NOT NULL,
  "name" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  "code" TEXT NOT NULL,
  CONSTRAINT "lab_review_document_types_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lab_review_document_types_name_key" UNIQUE ("name"),
  CONSTRAINT "lab_review_document_types_code_key" UNIQUE ("code"),
  CONSTRAINT "lab_review_document_types_name_not_blank_chk" CHECK (btrim("name") <> ''),
  CONSTRAINT "lab_review_document_types_code_not_blank_chk" CHECK (btrim("code") <> '')
);

CREATE TABLE "lab_review_type_materials" (
  "documentTypeId" INTEGER NOT NULL,
  "materialId" INTEGER NOT NULL,
  CONSTRAINT "lab_review_type_materials_pkey" PRIMARY KEY ("documentTypeId", "materialId")
);

CREATE INDEX "lab_review_type_materials_materialId_idx" ON "lab_review_type_materials" ("materialId");

CREATE TABLE "lab_review_supplier_manufacturers" (
  "supplierId" INTEGER NOT NULL,
  "manufacturerId" INTEGER NOT NULL,
  CONSTRAINT "lab_review_supplier_manufacturers_pkey" PRIMARY KEY ("supplierId", "manufacturerId")
);

CREATE INDEX "lab_review_supplier_manufacturers_manufacturerId_idx" ON "lab_review_supplier_manufacturers" ("manufacturerId");

CREATE TABLE "lab_review_material_manufacturers" (
  "materialId" INTEGER NOT NULL,
  "manufacturerId" INTEGER NOT NULL,
  CONSTRAINT "lab_review_material_manufacturers_pkey" PRIMARY KEY ("materialId", "manufacturerId")
);

CREATE INDEX "lab_review_material_manufacturers_manufacturerId_idx" ON "lab_review_material_manufacturers" ("manufacturerId");

CREATE TABLE "lab_review_object_counterparties" (
  "objectId" INTEGER NOT NULL,
  "counterpartyId" INTEGER NOT NULL,
  CONSTRAINT "lab_review_object_counterparties_pkey" PRIMARY KEY ("objectId", "counterpartyId")
);

CREATE INDEX "lab_review_object_counterparties_counterpartyId_idx" ON "lab_review_object_counterparties" ("counterpartyId");

CREATE TABLE "lab_review_sequences" (
  "documentTypeId" INTEGER NOT NULL,
  "lastNumber" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "lab_review_sequences_pkey" PRIMARY KEY ("documentTypeId"),
  CONSTRAINT "lab_review_sequences_nonnegative_chk" CHECK ("lastNumber" >= 0)
);

CREATE TABLE "lab_reviewed_documents" (
  "id" SERIAL NOT NULL,
  "objectId" INTEGER NOT NULL,
  "contractId" INTEGER,
  "guaranteeLetterNumber" TEXT,
  "incomingDate" DATE NOT NULL,
  "incomingNumber" TEXT NOT NULL,
  "supplierId" INTEGER,
  "contractorId" INTEGER NOT NULL,
  "constructionLayerId" INTEGER,
  "constructionLayerText" TEXT,
  "mixtureDescription" TEXT,
  "documentTypeId" INTEGER NOT NULL,
  "sequenceNumber" INTEGER NOT NULL,
  "compositionNumber" TEXT,
  "status" "LabReviewStatus" NOT NULL,
  "note" TEXT,
  "previousDocumentId" INTEGER,
  "createdById" INTEGER NOT NULL,
  "updatedById" INTEGER NOT NULL,
  "archivedAt" TIMESTAMPTZ(3),
  "archivedById" INTEGER,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "lab_reviewed_documents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lab_reviewed_documents_documentTypeId_sequenceNumber_key" UNIQUE ("documentTypeId", "sequenceNumber"),
  CONSTRAINT "lab_reviewed_documents_version_positive_chk" CHECK ("version" >= 1),
  CONSTRAINT "lab_reviewed_documents_sequence_positive_chk" CHECK ("sequenceNumber" > 0),
  CONSTRAINT "lab_reviewed_documents_incoming_number_not_blank_chk" CHECK (btrim("incomingNumber") <> ''),
  CONSTRAINT "lab_reviewed_documents_previous_not_self_chk" CHECK ("previousDocumentId" IS NULL OR "previousDocumentId" <> "id"),
  CONSTRAINT "lab_reviewed_documents_archive_pair_chk" CHECK (("archivedAt" IS NULL) = ("archivedById" IS NULL)),
  CONSTRAINT "lab_reviewed_documents_layer_exclusive_chk" CHECK ("constructionLayerId" IS NULL OR "constructionLayerText" IS NULL),
  CONSTRAINT "lab_reviewed_documents_guaranteeLetterNumber_not_blank_chk" CHECK ("guaranteeLetterNumber" IS NULL OR btrim("guaranteeLetterNumber") <> ''),
  CONSTRAINT "lab_reviewed_documents_constructionLayerText_not_blank_chk" CHECK ("constructionLayerText" IS NULL OR btrim("constructionLayerText") <> ''),
  CONSTRAINT "lab_reviewed_documents_mixtureDescription_not_blank_chk" CHECK ("mixtureDescription" IS NULL OR btrim("mixtureDescription") <> ''),
  CONSTRAINT "lab_reviewed_documents_compositionNumber_not_blank_chk" CHECK ("compositionNumber" IS NULL OR btrim("compositionNumber") <> '')
);

CREATE INDEX "lab_reviewed_documents_contractId_objectId_idx" ON "lab_reviewed_documents" ("contractId", "objectId");

CREATE INDEX "lab_reviewed_documents_objectId_idx" ON "lab_reviewed_documents" ("objectId");

CREATE INDEX "lab_reviewed_documents_incomingDate_idx" ON "lab_reviewed_documents" ("incomingDate");

CREATE INDEX "lab_reviewed_documents_createdAt_idx" ON "lab_reviewed_documents" ("createdAt");

CREATE INDEX "lab_reviewed_documents_status_incomingDate_idx" ON "lab_reviewed_documents" ("status", "incomingDate");

CREATE INDEX "lab_reviewed_documents_supplierId_idx" ON "lab_reviewed_documents" ("supplierId");

CREATE INDEX "lab_reviewed_documents_contractorId_idx" ON "lab_reviewed_documents" ("contractorId");

CREATE INDEX "lab_reviewed_documents_constructionLayerId_idx" ON "lab_reviewed_documents" ("constructionLayerId");

CREATE INDEX "lab_reviewed_documents_previousDocumentId_idx" ON "lab_reviewed_documents" ("previousDocumentId");

CREATE INDEX "lab_reviewed_documents_createdById_idx" ON "lab_reviewed_documents" ("createdById");

CREATE INDEX "lab_reviewed_documents_updatedById_idx" ON "lab_reviewed_documents" ("updatedById");

CREATE INDEX "lab_reviewed_documents_archivedById_idx" ON "lab_reviewed_documents" ("archivedById");

CREATE INDEX "lab_reviewed_documents_archivedAt_idx" ON "lab_reviewed_documents" ("archivedAt");

CREATE TABLE "lab_reviewed_document_reviewers" (
  "documentId" INTEGER NOT NULL,
  "userId" INTEGER NOT NULL,
  CONSTRAINT "lab_reviewed_document_reviewers_pkey" PRIMARY KEY ("documentId", "userId")
);

CREATE INDEX "lab_reviewed_document_reviewers_userId_idx" ON "lab_reviewed_document_reviewers" ("userId");

CREATE TABLE "lab_reviewed_document_materials" (
  "id" SERIAL NOT NULL,
  "documentId" INTEGER NOT NULL,
  "materialId" INTEGER,
  "manufacturerId" INTEGER,
  "position" INTEGER NOT NULL,
  CONSTRAINT "lab_reviewed_document_materials_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lab_reviewed_document_materials_documentId_position_key" UNIQUE ("documentId", "position"),
  CONSTRAINT "lab_reviewed_document_materials_position_positive_chk" CHECK ("position" > 0),
  CONSTRAINT "lab_reviewed_document_materials_not_empty_chk" CHECK ("materialId" IS NOT NULL OR "manufacturerId" IS NOT NULL)
);

CREATE INDEX "lab_reviewed_document_materials_materialId_idx" ON "lab_reviewed_document_materials" ("materialId");

CREATE INDEX "lab_reviewed_document_materials_manufacturerId_idx" ON "lab_reviewed_document_materials" ("manufacturerId");

CREATE TABLE "lab_reviewed_document_attachments" (
  "id" SERIAL NOT NULL,
  "documentId" INTEGER NOT NULL,
  "kind" "LabReviewAttachmentKind" NOT NULL,
  "storageKey" TEXT,
  "originalName" TEXT,
  "sizeBytes" BIGINT,
  "sha256" VARCHAR(64),
  "url" TEXT,
  "label" TEXT,
  "createdById" INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lab_reviewed_document_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lab_reviewed_document_attachments_storageKey_key" UNIQUE ("storageKey"),
  CONSTRAINT "lab_reviewed_document_attachments_payload_chk" CHECK (("kind" = 'PDF' AND "storageKey" IS NOT NULL AND btrim("storageKey") <> '' AND "originalName" IS NOT NULL AND btrim("originalName") <> '' AND "sizeBytes" IS NOT NULL AND "sizeBytes" > 0 AND "sha256" IS NOT NULL AND "sha256" ~ '^[0-9a-f]{64}$' AND "url" IS NULL) OR ("kind" = 'LINK' AND "url" IS NOT NULL AND btrim("url") <> '' AND "storageKey" IS NULL AND "originalName" IS NULL AND "sizeBytes" IS NULL AND "sha256" IS NULL))
);

CREATE INDEX "lab_reviewed_document_attachments_documentId_idx" ON "lab_reviewed_document_attachments" ("documentId");

CREATE INDEX "lab_reviewed_document_attachments_createdById_idx" ON "lab_reviewed_document_attachments" ("createdById");

CREATE TABLE "lab_review_temporary_access" (
  "id" SERIAL NOT NULL,
  "userId" INTEGER NOT NULL,
  "grantedById" INTEGER NOT NULL,
  "startsOn" DATE NOT NULL,
  "endsOn" DATE NOT NULL,
  "revokedAt" TIMESTAMPTZ(3),
  "revokedById" INTEGER,
  "expirationLoggedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "lab_review_temporary_access_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lab_review_temporary_access_version_positive_chk" CHECK ("version" >= 1),
  CONSTRAINT "lab_review_temporary_access_dates_order_chk" CHECK ("endsOn" >= "startsOn"),
  CONSTRAINT "lab_review_temporary_access_revocation_pair_chk" CHECK (("revokedAt" IS NULL) = ("revokedById" IS NULL)),
  CONSTRAINT "lab_review_temporary_access_not_self_grant_chk" CHECK ("userId" <> "grantedById")
);

CREATE INDEX "lab_review_temporary_access_userId_startsOn_endsOn_idx" ON "lab_review_temporary_access" ("userId", "startsOn", "endsOn");

CREATE INDEX "lab_review_temporary_access_endsOn_idx" ON "lab_review_temporary_access" ("endsOn");

CREATE INDEX "lab_review_temporary_access_grantedById_idx" ON "lab_review_temporary_access" ("grantedById");

CREATE INDEX "lab_review_temporary_access_revokedById_idx" ON "lab_review_temporary_access" ("revokedById");

ALTER TABLE "lab_review_contract_objects" ADD CONSTRAINT "lab_review_contract_objects_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "lab_review_contracts" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_contract_objects" ADD CONSTRAINT "lab_review_contract_objects_objectId_fkey" FOREIGN KEY ("objectId") REFERENCES "test_objects" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_counterparties" ADD CONSTRAINT "lab_review_counterparties_manufacturerId_fkey" FOREIGN KEY ("manufacturerId") REFERENCES "manufacturers" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_type_materials" ADD CONSTRAINT "lab_review_type_materials_documentTypeId_fkey" FOREIGN KEY ("documentTypeId") REFERENCES "lab_review_document_types" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_type_materials" ADD CONSTRAINT "lab_review_type_materials_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_supplier_manufacturers" ADD CONSTRAINT "lab_review_supplier_manufacturers_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "lab_review_counterparties" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_supplier_manufacturers" ADD CONSTRAINT "lab_review_supplier_manufacturers_manufacturerId_fkey" FOREIGN KEY ("manufacturerId") REFERENCES "manufacturers" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_material_manufacturers" ADD CONSTRAINT "lab_review_material_manufacturers_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_material_manufacturers" ADD CONSTRAINT "lab_review_material_manufacturers_manufacturerId_fkey" FOREIGN KEY ("manufacturerId") REFERENCES "manufacturers" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_object_counterparties" ADD CONSTRAINT "lab_review_object_counterparties_objectId_fkey" FOREIGN KEY ("objectId") REFERENCES "test_objects" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_object_counterparties" ADD CONSTRAINT "lab_review_object_counterparties_counterpartyId_fkey" FOREIGN KEY ("counterpartyId") REFERENCES "lab_review_counterparties" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_sequences" ADD CONSTRAINT "lab_review_sequences_documentTypeId_fkey" FOREIGN KEY ("documentTypeId") REFERENCES "lab_review_document_types" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_documents" ADD CONSTRAINT "lab_reviewed_documents_objectId_fkey" FOREIGN KEY ("objectId") REFERENCES "test_objects" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_documents" ADD CONSTRAINT "lab_reviewed_documents_contractId_objectId_fkey" FOREIGN KEY ("contractId", "objectId") REFERENCES "lab_review_contract_objects" ("contractId", "objectId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_documents" ADD CONSTRAINT "lab_reviewed_documents_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "lab_review_counterparties" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_documents" ADD CONSTRAINT "lab_reviewed_documents_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "lab_review_counterparties" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_documents" ADD CONSTRAINT "lab_reviewed_documents_constructionLayerId_fkey" FOREIGN KEY ("constructionLayerId") REFERENCES "lab_review_construction_layers" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_documents" ADD CONSTRAINT "lab_reviewed_documents_documentTypeId_fkey" FOREIGN KEY ("documentTypeId") REFERENCES "lab_review_document_types" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_documents" ADD CONSTRAINT "lab_reviewed_documents_previousDocumentId_fkey" FOREIGN KEY ("previousDocumentId") REFERENCES "lab_reviewed_documents" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_documents" ADD CONSTRAINT "lab_reviewed_documents_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "app_users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_documents" ADD CONSTRAINT "lab_reviewed_documents_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "app_users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_documents" ADD CONSTRAINT "lab_reviewed_documents_archivedById_fkey" FOREIGN KEY ("archivedById") REFERENCES "app_users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_document_reviewers" ADD CONSTRAINT "lab_reviewed_document_reviewers_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "lab_reviewed_documents" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_document_reviewers" ADD CONSTRAINT "lab_reviewed_document_reviewers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "app_users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_document_materials" ADD CONSTRAINT "lab_reviewed_document_materials_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "lab_reviewed_documents" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_document_materials" ADD CONSTRAINT "lab_reviewed_document_materials_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_document_materials" ADD CONSTRAINT "lab_reviewed_document_materials_manufacturerId_fkey" FOREIGN KEY ("manufacturerId") REFERENCES "manufacturers" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_document_attachments" ADD CONSTRAINT "lab_reviewed_document_attachments_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "lab_reviewed_documents" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_reviewed_document_attachments" ADD CONSTRAINT "lab_reviewed_document_attachments_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "app_users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_temporary_access" ADD CONSTRAINT "lab_review_temporary_access_userId_fkey" FOREIGN KEY ("userId") REFERENCES "app_users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_temporary_access" ADD CONSTRAINT "lab_review_temporary_access_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "app_users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "lab_review_temporary_access" ADD CONSTRAINT "lab_review_temporary_access_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "app_users" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

INSERT INTO "lab_review_document_types" ("code", "name", "updatedAt") VALUES
  ('БСТ', 'Состав бетонной смеси', CURRENT_TIMESTAMP),
  ('РАСТВ', 'Состав растворной смеси', CURRENT_TIMESTAMP),
  ('ЦПС', 'Состав цементно-песчаной смеси', CURRENT_TIMESTAMP),
  ('АБС', 'Состав асфальтобетонной смеси', CURRENT_TIMESTAMP),
  ('ЩПС', 'Состав щебеночно-песчаной смеси', CURRENT_TIMESTAMP),
  ('ТК', 'Технологическая карта', CURRENT_TIMESTAMP),
  ('ТР', 'Технологический регламент', CURRENT_TIMESTAMP),
  ('ППР', 'Проект производства работ', CURRENT_TIMESTAMP),
  ('УГ', 'Состав укрепленного грунта', CURRENT_TIMESTAMP),
  ('ОМС', 'Органоминеральная смесь', CURRENT_TIMESTAMP),
  ('АГБС', 'Асфальтогранулобетонная смесь', CURRENT_TIMESTAMP),
  ('РРК', 'Руководство по контролю качества работ', CURRENT_TIMESTAMP);

INSERT INTO "lab_review_sequences" ("documentTypeId") SELECT "id" FROM "lab_review_document_types";

COMMIT;
