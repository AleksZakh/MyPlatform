-- Run ONLY on a disposable TEST database after migrate deploy; no production use.
-- The transaction rolls back fixture rows, but sequence counters can advance.
BEGIN;
DO $$
DECLARE
  obj integer;
  actor integer;
  contractor integer;
  c integer;
  typ integer;
  doc integer;
  seq integer;
BEGIN
  SELECT id INTO obj FROM test_objects LIMIT 1;
  SELECT id INTO actor FROM app_users LIMIT 1;
  IF obj IS NULL OR actor IS NULL THEN
    RAISE EXCEPTION 'Smoke test needs at least one existing TestObject and User in the test database';
  END IF;
  INSERT INTO lab_review_counterparties (name, "isContractor", "updatedAt")
    VALUES ('__rrd_smoke_' || txid_current(), true, CURRENT_TIMESTAMP) RETURNING id INTO contractor;
  INSERT INTO lab_review_contracts (number, "updatedAt")
    VALUES ('__rrd_smoke_' || txid_current(), CURRENT_TIMESTAMP) RETURNING id INTO c;
  SELECT id INTO STRICT typ FROM lab_review_document_types WHERE code = 'БСТ';
  SELECT COALESCE(max("sequenceNumber"),0)+1 INTO seq FROM lab_reviewed_documents WHERE "documentTypeId"=typ;
  INSERT INTO lab_reviewed_documents ("objectId", "incomingDate", "incomingNumber", "contractorId", "documentTypeId", "sequenceNumber", status, "createdById", "updatedById", "updatedAt")
    VALUES (obj, DATE '2026-12-11', '__rrd_smoke', contractor, typ, seq, 'NOT_RECOMMENDED', actor, actor, CURRENT_TIMESTAMP)
    RETURNING id INTO doc;
  BEGIN
    UPDATE lab_reviewed_documents SET "contractId"=c WHERE id=doc;
    RAISE EXCEPTION 'An unrelated contract was accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  INSERT INTO lab_review_contract_objects ("contractId", "objectId") VALUES (c,obj);
  UPDATE lab_reviewed_documents SET "contractId"=c, "guaranteeLetterNumber"='TEST-LETTER' WHERE id=doc;
  INSERT INTO lab_reviewed_document_reviewers ("documentId", "userId") VALUES (doc,actor);
  BEGIN
    INSERT INTO lab_reviewed_document_reviewers ("documentId", "userId") VALUES (doc,actor);
    RAISE EXCEPTION 'Duplicate reviewer was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO lab_reviewed_documents ("objectId", "incomingDate", "incomingNumber", "contractorId", "documentTypeId", "sequenceNumber", status, "createdById", "updatedById", "updatedAt")
      VALUES (obj,DATE '2026-12-11','__rrd_duplicate',contractor,typ,seq,'RECOMMENDED',actor,actor,CURRENT_TIMESTAMP);
    RAISE EXCEPTION 'Duplicate sequence number was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO lab_reviewed_document_materials ("documentId",position) VALUES (doc,1);
    RAISE EXCEPTION 'Empty material row was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  INSERT INTO lab_reviewed_document_attachments ("documentId",kind,url,"createdById") VALUES (doc,'LINK','https://example.invalid/rrd-smoke',actor);
  BEGIN
    INSERT INTO lab_reviewed_document_attachments ("documentId",kind,url,"createdById") VALUES (doc,'PDF','https://example.invalid/rrd-smoke',actor);
    RAISE EXCEPTION 'Invalid PDF payload was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  RAISE NOTICE 'RRD schema smoke passed';
END $$;
ROLLBACK;
