BEGIN;
DO $$ BEGIN
  IF to_regclass('upts_bitrix_records') IS NOT NULL THEN
    RAISE EXCEPTION 'Legacy Bitrix table exists; normalized migration requires a separate data migration';
  END IF;
END $$;
-- CreateTable
CREATE TABLE "upts_import_sources" (
    "id" UUID NOT NULL,
    "sourcePortal" VARCHAR(250) NOT NULL,
    "entityType" VARCHAR(40) NOT NULL,
    "externalId" VARCHAR(100) NOT NULL,
    "contractId" INTEGER NOT NULL,
    "sourceHash" VARCHAR(64) NOT NULL,
    "mappingVersion" VARCHAR(40) NOT NULL,
    "rawValues" JSONB NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importedBy" INTEGER NOT NULL,

    CONSTRAINT "upts_import_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_import_issues" (
    "id" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "message" TEXT NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "upts_import_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_case_objects" (
    "id" UUID NOT NULL,
    "contractId" INTEGER NOT NULL,
    "objectId" INTEGER NOT NULL,
    "role" VARCHAR(20) NOT NULL,

    CONSTRAINT "upts_case_objects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_object_observations" (
    "id" UUID NOT NULL,
    "caseObjectId" UUID NOT NULL,
    "observedAt" TIMESTAMP(3),
    "areaSqM" DECIMAL(40,10),
    "lengthKm" DECIMAL(40,10),
    "road" TEXT,
    "region" TEXT,
    "district" TEXT,
    "constructionStage" TEXT,
    "landCategory" TEXT,
    "permittedUseDescription" TEXT,

    CONSTRAINT "upts_object_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_parties" (
    "id" UUID NOT NULL,
    "displayName" TEXT NOT NULL,
    "identityStatus" VARCHAR(20) NOT NULL DEFAULT 'UNVERIFIED',
    "taxId" VARCHAR(12),

    CONSTRAINT "upts_parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_property_rights" (
    "id" UUID NOT NULL,
    "contractId" INTEGER NOT NULL,
    "objectId" INTEGER NOT NULL,
    "partyId" UUID NOT NULL,
    "rightType" TEXT,
    "shareNumerator" INTEGER,
    "shareDenominator" INTEGER,

    CONSTRAINT "upts_property_rights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_case_assignments" (
    "id" UUID NOT NULL,
    "contractId" INTEGER NOT NULL,
    "role" VARCHAR(40) NOT NULL,
    "userId" INTEGER,
    "candidateName" TEXT,

    CONSTRAINT "upts_case_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_submissions" (
    "id" UUID NOT NULL,
    "contractId" INTEGER NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "recipient" TEXT,
    "number" TEXT NOT NULL,
    "submittedOn" DATE,

    CONSTRAINT "upts_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_documents" (
    "id" UUID NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "title" TEXT NOT NULL,
    "number" TEXT,
    "documentDate" DATE,

    CONSTRAINT "upts_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_case_documents" (
    "id" UUID NOT NULL,
    "contractId" INTEGER NOT NULL,
    "documentId" UUID NOT NULL,

    CONSTRAINT "upts_case_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_document_resources" (
    "id" UUID NOT NULL,
    "contractId" INTEGER NOT NULL,
    "documentId" UUID,
    "sourceField" TEXT NOT NULL,
    "externalUrl" TEXT NOT NULL,
    "role" VARCHAR(20) NOT NULL,
    "storedFileId" UUID,

    CONSTRAINT "upts_document_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_court_cases" (
    "id" UUID NOT NULL,
    "number" TEXT,
    "courtName" TEXT,

    CONSTRAINT "upts_court_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_case_court_cases" (
    "id" UUID NOT NULL,
    "contractId" INTEGER NOT NULL,
    "courtCaseId" UUID NOT NULL,

    CONSTRAINT "upts_case_court_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_claims" (
    "id" UUID NOT NULL,
    "contractId" INTEGER NOT NULL,
    "courtCaseId" UUID,
    "number" TEXT NOT NULL,
    "filedOn" DATE,

    CONSTRAINT "upts_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_compensations" (
    "id" UUID NOT NULL,
    "contractId" INTEGER NOT NULL,
    "kind" VARCHAR(30) NOT NULL,
    "amount" DECIMAL(40,10) NOT NULL,
    "currency" CHAR(3) NOT NULL,

    CONSTRAINT "upts_compensations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_payments" (
    "id" UUID NOT NULL,
    "contractId" INTEGER NOT NULL,
    "paidOn" DATE NOT NULL,
    "amount" DECIMAL(40,10),
    "currency" CHAR(3),

    CONSTRAINT "upts_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_case_events" (
    "id" UUID NOT NULL,
    "contractId" INTEGER NOT NULL,
    "eventType" VARCHAR(60) NOT NULL,
    "occurredOn" DATE NOT NULL,
    "sourceField" TEXT NOT NULL,

    CONSTRAINT "upts_case_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upts_import_entities" (
    "id" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "kind" VARCHAR(40) NOT NULL,

    CONSTRAINT "upts_import_entities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "upts_import_sources_contractId_idx" ON "upts_import_sources"("contractId");

-- CreateIndex
CREATE INDEX "upts_import_sources_importedBy_idx" ON "upts_import_sources"("importedBy");

-- CreateIndex
CREATE UNIQUE INDEX "upts_import_sources_sourcePortal_entityType_externalId_key" ON "upts_import_sources"("sourcePortal", "entityType", "externalId");

-- CreateIndex
CREATE INDEX "upts_import_issues_sourceId_resolvedAt_idx" ON "upts_import_issues"("sourceId", "resolvedAt");

-- CreateIndex
CREATE INDEX "upts_case_objects_objectId_idx" ON "upts_case_objects"("objectId");

-- CreateIndex
CREATE UNIQUE INDEX "upts_case_objects_contractId_objectId_role_key" ON "upts_case_objects"("contractId", "objectId", "role");

-- CreateIndex
CREATE INDEX "upts_object_observations_caseObjectId_idx" ON "upts_object_observations"("caseObjectId");

-- CreateIndex
CREATE INDEX "upts_parties_taxId_idx" ON "upts_parties"("taxId");

-- CreateIndex
CREATE INDEX "upts_property_rights_objectId_partyId_idx" ON "upts_property_rights"("objectId", "partyId");

-- CreateIndex
CREATE INDEX "upts_property_rights_partyId_idx" ON "upts_property_rights"("partyId");

-- CreateIndex
CREATE INDEX "upts_property_rights_contractId_idx" ON "upts_property_rights"("contractId");

-- CreateIndex
CREATE INDEX "upts_case_assignments_contractId_role_idx" ON "upts_case_assignments"("contractId", "role");

-- CreateIndex
CREATE INDEX "upts_case_assignments_userId_idx" ON "upts_case_assignments"("userId");

-- CreateIndex
CREATE INDEX "upts_submissions_contractId_kind_idx" ON "upts_submissions"("contractId", "kind");

-- CreateIndex
CREATE INDEX "upts_submissions_number_idx" ON "upts_submissions"("number");

-- CreateIndex
CREATE INDEX "upts_documents_kind_documentDate_idx" ON "upts_documents"("kind", "documentDate");

-- CreateIndex
CREATE INDEX "upts_case_documents_documentId_idx" ON "upts_case_documents"("documentId");

-- CreateIndex
CREATE UNIQUE INDEX "upts_case_documents_contractId_documentId_key" ON "upts_case_documents"("contractId", "documentId");

-- CreateIndex
CREATE INDEX "upts_document_resources_contractId_idx" ON "upts_document_resources"("contractId");

-- CreateIndex
CREATE INDEX "upts_document_resources_documentId_idx" ON "upts_document_resources"("documentId");

-- CreateIndex
CREATE INDEX "upts_document_resources_storedFileId_idx" ON "upts_document_resources"("storedFileId");

-- CreateIndex
CREATE INDEX "upts_case_court_cases_courtCaseId_idx" ON "upts_case_court_cases"("courtCaseId");

-- CreateIndex
CREATE UNIQUE INDEX "upts_case_court_cases_contractId_courtCaseId_key" ON "upts_case_court_cases"("contractId", "courtCaseId");

-- CreateIndex
CREATE INDEX "upts_claims_contractId_idx" ON "upts_claims"("contractId");

-- CreateIndex
CREATE INDEX "upts_claims_courtCaseId_idx" ON "upts_claims"("courtCaseId");

-- CreateIndex
CREATE INDEX "upts_compensations_contractId_kind_idx" ON "upts_compensations"("contractId", "kind");

-- CreateIndex
CREATE INDEX "upts_payments_contractId_paidOn_idx" ON "upts_payments"("contractId", "paidOn");

-- CreateIndex
CREATE INDEX "upts_case_events_contractId_occurredOn_idx" ON "upts_case_events"("contractId", "occurredOn");

-- CreateIndex
CREATE INDEX "upts_import_entities_sourceId_kind_idx" ON "upts_import_entities"("sourceId", "kind");

-- AddForeignKey
ALTER TABLE "upts_import_sources" ADD CONSTRAINT "upts_import_sources_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_import_sources" ADD CONSTRAINT "upts_import_sources_importedBy_fkey" FOREIGN KEY ("importedBy") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_import_issues" ADD CONSTRAINT "upts_import_issues_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "upts_import_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_objects" ADD CONSTRAINT "upts_case_objects_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_objects" ADD CONSTRAINT "upts_case_objects_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_objects" ADD CONSTRAINT "upts_case_objects_objectId_fkey" FOREIGN KEY ("objectId") REFERENCES "upts_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_object_observations" ADD CONSTRAINT "upts_object_observations_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_object_observations" ADD CONSTRAINT "upts_object_observations_caseObjectId_fkey" FOREIGN KEY ("caseObjectId") REFERENCES "upts_case_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_parties" ADD CONSTRAINT "upts_parties_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_property_rights" ADD CONSTRAINT "upts_property_rights_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_property_rights" ADD CONSTRAINT "upts_property_rights_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_property_rights" ADD CONSTRAINT "upts_property_rights_objectId_fkey" FOREIGN KEY ("objectId") REFERENCES "upts_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_property_rights" ADD CONSTRAINT "upts_property_rights_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "upts_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_assignments" ADD CONSTRAINT "upts_case_assignments_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_assignments" ADD CONSTRAINT "upts_case_assignments_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_assignments" ADD CONSTRAINT "upts_case_assignments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_submissions" ADD CONSTRAINT "upts_submissions_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_submissions" ADD CONSTRAINT "upts_submissions_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_documents" ADD CONSTRAINT "upts_documents_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_documents" ADD CONSTRAINT "upts_case_documents_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_documents" ADD CONSTRAINT "upts_case_documents_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_documents" ADD CONSTRAINT "upts_case_documents_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "upts_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_document_resources" ADD CONSTRAINT "upts_document_resources_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_document_resources" ADD CONSTRAINT "upts_document_resources_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_document_resources" ADD CONSTRAINT "upts_document_resources_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "upts_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_document_resources" ADD CONSTRAINT "upts_document_resources_storedFileId_fkey" FOREIGN KEY ("storedFileId") REFERENCES "work_project_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_court_cases" ADD CONSTRAINT "upts_court_cases_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_court_cases" ADD CONSTRAINT "upts_case_court_cases_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_court_cases" ADD CONSTRAINT "upts_case_court_cases_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_court_cases" ADD CONSTRAINT "upts_case_court_cases_courtCaseId_fkey" FOREIGN KEY ("courtCaseId") REFERENCES "upts_court_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_claims" ADD CONSTRAINT "upts_claims_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_claims" ADD CONSTRAINT "upts_claims_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_claims" ADD CONSTRAINT "upts_claims_courtCaseId_fkey" FOREIGN KEY ("courtCaseId") REFERENCES "upts_court_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_compensations" ADD CONSTRAINT "upts_compensations_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_compensations" ADD CONSTRAINT "upts_compensations_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_payments" ADD CONSTRAINT "upts_payments_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_payments" ADD CONSTRAINT "upts_payments_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_events" ADD CONSTRAINT "upts_case_events_id_fkey" FOREIGN KEY ("id") REFERENCES "upts_import_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_case_events" ADD CONSTRAINT "upts_case_events_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "upts_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upts_import_entities" ADD CONSTRAINT "upts_import_entities_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "upts_import_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "upts_object_observations" ADD CONSTRAINT "upts_observation_nonnegative" CHECK (("areaSqM" IS NULL OR "areaSqM" >= 0) AND ("lengthKm" IS NULL OR "lengthKm" >= 0));
ALTER TABLE "upts_property_rights" ADD CONSTRAINT "upts_share_valid" CHECK (("shareNumerator" IS NULL AND "shareDenominator" IS NULL) OR ("shareNumerator" IS NOT NULL AND "shareDenominator" IS NOT NULL AND "shareNumerator" > 0 AND "shareDenominator" >= "shareNumerator"));
ALTER TABLE "upts_case_assignments" ADD CONSTRAINT "upts_assignment_resolved_or_candidate" CHECK (("userId" IS NOT NULL AND "candidateName" IS NULL) OR ("userId" IS NULL AND "candidateName" IS NOT NULL));
ALTER TABLE "upts_compensations" ADD CONSTRAINT "upts_compensation_nonnegative" CHECK ("amount" >= 0);
ALTER TABLE "upts_payments" ADD CONSTRAINT "upts_payment_amount_currency" CHECK (("amount" IS NULL AND "currency" IS NULL) OR ("amount" IS NOT NULL AND "currency" IS NOT NULL AND "amount" >= 0));
COMMIT;
