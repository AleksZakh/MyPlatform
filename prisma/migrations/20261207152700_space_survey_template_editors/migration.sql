BEGIN;
CREATE TABLE "space_survey_template_editors" (
 "surveyId" INTEGER NOT NULL, "userId" INTEGER NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "space_survey_template_editors_pkey" PRIMARY KEY ("surveyId", "userId"),
 CONSTRAINT "space_survey_template_editors_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "space_surveys"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "space_survey_template_editors_userId_fkey" FOREIGN KEY ("userId") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "space_survey_template_editors_userId_surveyId_idx" ON "space_survey_template_editors"("userId", "surveyId");
COMMIT;
