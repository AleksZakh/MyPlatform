#!/usr/bin/env python3
"""Static contract tests. Not a substitute for prisma validate or PostgreSQL."""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = (ROOT / 'prisma/schema.prisma').read_text()
SQL = (ROOT / 'prisma/migrations/20261211150000_lab_reviewed_documents_data_model/migration.sql').read_text()
ORG = (ROOT/'prisma/migrations/20261216190000_rrd_organizations/migration.sql').read_text()
HISTORY = (ROOT/'prisma/migrations/20261217010000_rrd_historical_reviewers/migration.sql').read_text()
CAT = (ROOT / 'shared/lab-reviewed-documents/catalog.ts').read_text()
TABLES = set('lab_review_contracts lab_review_contract_objects lab_review_counterparties lab_review_construction_layers lab_review_document_types lab_review_type_materials lab_review_supplier_manufacturers lab_review_material_manufacturers lab_review_object_counterparties lab_review_sequences lab_reviewed_documents lab_reviewed_document_reviewers lab_reviewed_document_materials lab_reviewed_document_attachments lab_review_temporary_access'.split())

def model(name):
    return re.search(r'^model '+name+r' \{\n(.*?)^\}', SCHEMA, re.M|re.S)[1]

def table(name):
    return re.search(r'CREATE TABLE "'+name+r'" \(\n(.*?)\n\);', SQL, re.S)[1]

class TestSchema(unittest.TestCase):
    def test_only_additive_sql(self):
        self.assertEqual(set(re.findall(r'CREATE TABLE "(\w+)"', SQL)), TABLES)
        self.assertFalse(re.search(r'(?im)^\s*(DROP|DELETE|UPDATE|TRUNCATE)\s', SQL))
        self.assertTrue(set(re.findall(r'ALTER TABLE "(\w+)"', SQL)) <= TABLES)
        self.assertTrue(SQL.strip().endswith('COMMIT;'))
    def test_seed_codes_and_counters(self):
        codes = re.findall(r"\{ code: '([^']+)', name: '([^']+)' \}", CAT)
        seed = re.findall(r"\('([^']+)', '([^']+)', CURRENT_TIMESTAMP\)", SQL)
        self.assertEqual(codes, seed)
        self.assertEqual(len(seed), 12)
        self.assertEqual(set(re.findall(r'INSERT INTO "(\w+)"', SQL)), {'lab_review_document_types','lab_review_sequences'})
    def test_status_is_required_with_two_values(self):
        self.assertEqual(re.search(r'enum LabReviewStatus \{(.*?)\}', SCHEMA, re.S)[1].split(), ['RECOMMENDED','NOT_RECOMMENDED'])
        self.assertIn('"status" "LabReviewStatus" NOT NULL', table('lab_reviewed_documents'))
    def test_optional_contract_and_letter(self):
        doc = table('lab_reviewed_documents')
        self.assertRegex(doc, r'"contractId" INTEGER,')
        self.assertRegex(doc, r'"guaranteeLetterNumber" TEXT,')
        self.assertIn('"objectId" INTEGER NOT NULL', doc)
        self.assertIn('FOREIGN KEY ("contractId", "objectId") REFERENCES "lab_review_contract_objects" ("contractId", "objectId")', SQL)
    def test_required_fields_and_dates(self):
        doc = table('lab_reviewed_documents')
        for col,typ in [('incomingDate','DATE'),('incomingNumber','TEXT'),('contractorId','INTEGER'),('documentTypeId','INTEGER'),('createdById','INTEGER'),('updatedById','INTEGER')]:
            self.assertIn(f'"{col}" {typ} NOT NULL', doc)
        self.assertIn('btrim("incomingNumber") <> \'\'',doc)
        self.assertIn('"createdAt" TIMESTAMPTZ(3)',doc)
    def test_numbering_and_archiving(self):
        doc = table('lab_reviewed_documents')
        self.assertIn('UNIQUE ("documentTypeId", "sequenceNumber")',doc)
        self.assertIn('CHECK ("sequenceNumber" > 0)',doc)
        self.assertIn('("archivedAt" IS NULL) = ("archivedById" IS NULL)',doc)
        self.assertIn('"version" >= 1',doc)
    def test_repeated_review(self):
        self.assertIn('FOREIGN KEY ("previousDocumentId") REFERENCES "lab_reviewed_documents" ("id")', SQL)
        self.assertIn('"previousDocumentId" <> "id"',table('lab_reviewed_documents'))
    def test_components_and_reviewers_independent(self):
        pairs = table('lab_reviewed_document_materials')
        self.assertIn('UNIQUE ("documentId", "position")',pairs)
        self.assertIn('"materialId" IS NOT NULL OR "manufacturerId" IS NOT NULL',pairs)
        self.assertNotRegex(pairs,r'"position"\s*<=\s*10')
        self.assertIn('PRIMARY KEY ("documentId", "userId")',table('lab_reviewed_document_reviewers'))
    def test_shared_references(self):
        for name in ('test_objects','materials','manufacturers','app_users'):
            self.assertIn(f'REFERENCES "{name}" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT', SQL)
        self.assertNotRegex(SQL,r'REFERENCES "(?:diagnostic|upts|ointo)_')
        self.assertIn('reviewedDocumentCounterparty LabReviewCounterparty?', model('Manufacturer'))
    def test_attachment_payload(self):
        s=table('lab_reviewed_document_attachments')
        self.assertIn('"kind" = \'PDF\'',s); self.assertIn('"kind" = \'LINK\'',s)
        self.assertIn('"sizeBytes" > 0',s); self.assertIn('"sha256" ~ \'^[0-9a-f]{64}$\'',s)
        self.assertIn('UNIQUE ("storageKey")',s)
    def test_temporary_access(self):
        s=table('lab_review_temporary_access')
        self.assertIn('"endsOn" >= "startsOn"',s)
        self.assertIn('"userId" <> "grantedById"',s)
        self.assertIn('("revokedAt" IS NULL) = ("revokedById" IS NULL)',s)
        self.assertNotIn('INSERT INTO "user_permissions"',SQL)
    def test_organization_migration(self):
        self.assertIn('isManufacturer Boolean',model('LabReviewCounterparty'))
        self.assertIn('manufacturer LabReviewCounterparty?',model('LabReviewedDocumentMaterial'))
        self.assertIn('FOREIGN KEY ("manufacturerId") REFERENCES lab_review_counterparties(id)',ORG)
        self.assertIn('UPDATE lab_reviewed_document_materials l',ORG)
        self.assertIn('CREATE UNIQUE INDEX "rrd_source_key"',ORG)
        self.assertIn('WHERE "archivedAt" IS NULL',ORG)
        self.assertIn('rrd_object_preferences',ORG)
        self.assertIn('CREATE TABLE rrd_secondary_manufacturers',ORG)
        self.assertIn('CREATE TABLE rrd_additional_objects',ORG)
        self.assertIn('PRIMARY KEY ("documentId","objectId")',ORG)
        self.assertIn('isLegacyCopy Boolean @default(false)',model('LabReviewCounterparty'))
        self.assertNotRegex(ORG,r'(?i)(DELETE FROM|UPDATE|DROP TABLE) manufacturers\b')
    def test_historical_reviewers(self):
        self.assertIn('pendingReviewerId Int?',model('LabReviewedDocument'))
        self.assertIn('@@unique([source, name]',model('RrdHistoricalReviewer'))
        self.assertIn('CREATE TABLE rrd_historical_reviewers',HISTORY)
        self.assertIn('CHECK ("pendingReviewerId" IS NULL OR "sourceKey" IS NOT NULL)',HISTORY)
        self.assertIn('REFERENCES app_users(id) ON DELETE RESTRICT',HISTORY)
        self.assertNotRegex(HISTORY,r'(?im)^\s*(?:INSERT|UPDATE|DELETE|DROP|TRUNCATE)\s')
        for name in re.findall(r'map: "([^"]+)"',model('RrdHistoricalReviewer')):
            self.assertIn('"'+name+'"',HISTORY)
    def test_model_sql_alignment(self):
        mappings = {}
        for name,body in re.findall(r'^model (\w+) \{\n(.*?)^\}', SCHEMA,re.M|re.S):
            m=re.search(r'@@map\("([^"]+)"\)',body)
            if m and m[1] in TABLES: mappings[m[1]]=body
        self.assertEqual(set(mappings), TABLES)
        for t,body in mappings.items():
            ddl=table(t)
            schema_fields=set(re.findall(r'^  (\w+) (?:Int|BigInt|String|Boolean|DateTime|LabReviewStatus|LabReviewAttachmentKind)\??(?:\s|$)',body,re.M))
            sql_fields=set(re.findall(r'^  "(\w+)" ',ddl,re.M))
            for modification in re.findall(r'ALTER TABLE '+t+r'\s+([^;]+);',ORG+'\n'+HISTORY):
                sql_fields.update(re.findall(r'ADD COLUMN "(\w+)"',modification))
            self.assertEqual(schema_fields,sql_fields,t)
            for name in re.findall(r'map: "([^"]+)"',body):
                self.assertIn('"'+name+'"',SQL+"\n"+ORG+"\n"+HISTORY)
                self.assertLessEqual(len(name.encode()),63)
        fks=re.findall(r'ADD CONSTRAINT "([^"]+)" FOREIGN KEY',SQL)
        self.assertEqual(len(fks),32)
        for name in fks:
            self.assertIn('map: "'+name+'"',SCHEMA)

if __name__ == '__main__': unittest.main(verbosity=2)
