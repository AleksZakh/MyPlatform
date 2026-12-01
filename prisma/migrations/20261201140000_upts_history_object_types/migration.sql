-- Extend the legacy SQL CHECK constraints as well as the application validators.
-- This is a NEW migration: do not edit the already applied history migration.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE "upts_contracts"
  DROP CONSTRAINT "upts_contract_type_check",
  ADD CONSTRAINT "upts_contract_type_check"
    CHECK ("contractType" IN ('LAND','OKS','ZOUIT','IPE','MARKS','OTHER','TERRITORY','DPT'));

ALTER TABLE "upts_work_definitions"
  DROP CONSTRAINT "upts_work_definitions_contractType_check",
  ADD CONSTRAINT "upts_work_definitions_contractType_check"
    CHECK ("contractType" IN ('LAND','OKS','ZOUIT','IPE','MARKS','OTHER','TERRITORY','DPT'));

ALTER TABLE "upts_work_templates"
  DROP CONSTRAINT "upts_work_templates_contractType_check",
  ADD CONSTRAINT "upts_work_templates_contractType_check"
    CHECK ("contractType" IN ('LAND','OKS','ZOUIT','IPE','MARKS','OTHER','TERRITORY','DPT'));

COMMIT;
