-- Additive schema only. No file import, grants or changes to existing equipment.
BEGIN;
CREATE TABLE "ointo_file_blobs" (
  "sha256" VARCHAR(64) PRIMARY KEY,
  "relativeKey" VARCHAR(70) NOT NULL UNIQUE,
  "bytes" BIGINT NOT NULL,
  "extension" VARCHAR(8) NOT NULL,
  "verifiedAt" TIMESTAMPTZ(3) NOT NULL,
  "scannedAt" TIMESTAMPTZ(3) NOT NULL,
  "scanEngine" VARCHAR(255) NOT NULL,
  "scanEvidenceSha256" VARCHAR(64) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ointo_blob_hash_ck" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "ointo_blob_key_ck" CHECK ("relativeKey" = substring("sha256" from 1 for 2) || '/' || substring("sha256" from 3 for 2) || '/' || "sha256"),
  CONSTRAINT "ointo_blob_size_ck" CHECK ("bytes" > 0 AND "bytes" <= 9007199254740991),
  CONSTRAINT "ointo_blob_extension_ck" CHECK ("extension" IN ('pdf','jpg','png','webp','doc','xls','docx','xlsx')),
  CONSTRAINT "ointo_blob_scan_ck" CHECK (btrim("scanEngine") <> '' AND "scanEvidenceSha256" ~ '^[0-9a-f]{64}$')
);
CREATE TABLE "ointo_asset_attachments" (
  "id" SERIAL PRIMARY KEY,
  "assetId" INTEGER NOT NULL REFERENCES "ointo_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "blobSha256" VARCHAR(64) NOT NULL REFERENCES "ointo_file_blobs"("sha256") ON DELETE RESTRICT ON UPDATE CASCADE,
  "kind" VARCHAR(16) NOT NULL,
  "originalName" TEXT NOT NULL,
  "legacyFileId" VARCHAR(100) NOT NULL,
  "sourceCell" VARCHAR(100) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ointo_attachment_kind_ck" CHECK ("kind" IN ('DOCUMENT','PHOTO','CERTIFICATE')),
  CONSTRAINT "ointo_attachment_origin_ck" CHECK ("legacyFileId" ~ '^[0-9]{1,100}$' AND btrim("sourceCell") <> '')
);
CREATE UNIQUE INDEX "ointo_asset_attachment_origin_uq" ON "ointo_asset_attachments" ("assetId", "legacyFileId", "sourceCell", "kind");
CREATE INDEX "ointo_asset_attachment_asset_kind_idx" ON "ointo_asset_attachments" ("assetId", "kind", "id");
CREATE INDEX "ointo_asset_attachment_blob_idx" ON "ointo_asset_attachments" ("blobSha256");
COMMIT;
