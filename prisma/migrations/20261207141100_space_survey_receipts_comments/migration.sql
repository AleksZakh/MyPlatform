BEGIN;
ALTER TABLE "space_survey_participants" ADD COLUMN "receipt" JSONB;
ALTER TABLE "space_survey_responses" ADD COLUMN "comments" JSONB;
COMMIT;
