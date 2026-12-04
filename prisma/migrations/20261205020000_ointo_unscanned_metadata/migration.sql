-- Additive migration: preserve actual scan evidence. Never manufacture a scan record.
BEGIN;
ALTER TABLE "ointo_file_blobs"
  ADD COLUMN "scanStatus" VARCHAR(16) NOT NULL DEFAULT 'SCANNED',
  ALTER COLUMN "scannedAt" DROP NOT NULL,
  ALTER COLUMN "scanEngine" DROP NOT NULL,
  ALTER COLUMN "scanEvidenceSha256" DROP NOT NULL;
ALTER TABLE "ointo_file_blobs" ALTER COLUMN "scanStatus" SET DEFAULT 'NOT_SCANNED';
ALTER TABLE "ointo_file_blobs" DROP CONSTRAINT "ointo_blob_scan_ck";
ALTER TABLE "ointo_file_blobs" ADD CONSTRAINT "ointo_blob_scan_ck" CHECK (
  ("scanStatus" = 'NOT_SCANNED' AND "scannedAt" IS NULL AND "scanEngine" IS NULL AND "scanEvidenceSha256" IS NULL)
  OR
  ("scanStatus" = 'SCANNED' AND "scannedAt" IS NOT NULL AND "scanEngine" IS NOT NULL AND btrim("scanEngine") <> ''
    AND "scanEvidenceSha256" IS NOT NULL AND "scanEvidenceSha256" ~ '^[0-9a-f]{64}$')
);
COMMIT;
