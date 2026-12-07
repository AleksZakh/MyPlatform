BEGIN;
CREATE TABLE "space_surveys" (
 "id" SERIAL NOT NULL PRIMARY KEY, "ownerId" INTEGER,
 "title" VARCHAR(180) NOT NULL, "description" TEXT NOT NULL, "definition" JSONB NOT NULL,
 "state" VARCHAR(16) NOT NULL DEFAULT 'DRAFT', "revision" INTEGER NOT NULL DEFAULT 1,
 "startAt" TIMESTAMP(3), "endAt" TIMESTAMP(3), "launchedAt" TIMESTAMP(3), "audienceCount" INTEGER NOT NULL DEFAULT 0,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "space_surveys_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "app_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "space_surveys_ownerId_state_idx" ON "space_surveys"("ownerId","state");
CREATE INDEX "space_surveys_state_startAt_endAt_idx" ON "space_surveys"("state","startAt","endAt");
CREATE TABLE "space_survey_participants" (
 "surveyId" INTEGER NOT NULL, "userId" INTEGER NOT NULL, "submitted" BOOLEAN NOT NULL DEFAULT false,
 PRIMARY KEY ("surveyId","userId"),
 CONSTRAINT "space_survey_participants_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "space_surveys"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "space_survey_participants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "space_survey_participants_userId_surveyId_idx" ON "space_survey_participants"("userId","surveyId");
CREATE TABLE "space_survey_responses" (
 "id" UUID NOT NULL PRIMARY KEY, "surveyId" INTEGER NOT NULL, "answers" JSONB NOT NULL,
 CONSTRAINT "space_survey_responses_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "space_surveys"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "space_survey_responses_surveyId_idx" ON "space_survey_responses"("surveyId");
CREATE TABLE "space_survey_mail" (
 "id" SERIAL NOT NULL PRIMARY KEY, "surveyId" INTEGER NOT NULL, "userId" INTEGER NOT NULL,
 "kind" VARCHAR(16) NOT NULL, "state" VARCHAR(16) NOT NULL DEFAULT 'PENDING', "availableAt" TIMESTAMP(3) NOT NULL, "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "space_survey_mail_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "space_surveys"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "space_survey_mail_userId_fkey" FOREIGN KEY ("userId") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "space_survey_mail_surveyId_userId_kind_key" ON "space_survey_mail"("surveyId","userId","kind");
CREATE INDEX "space_survey_mail_state_availableAt_idx" ON "space_survey_mail"("state","availableAt");
CREATE INDEX "space_survey_mail_userId_idx" ON "space_survey_mail"("userId");
COMMIT;
