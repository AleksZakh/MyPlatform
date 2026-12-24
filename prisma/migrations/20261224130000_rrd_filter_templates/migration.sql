-- Stored separately from the incoming inspection registry. Existing records are untouched.
CREATE TABLE "rrd_filter_templates" (
  "id" SERIAL PRIMARY KEY,
  "ownerId" INTEGER NOT NULL REFERENCES "app_users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" VARCHAR(120) NOT NULL, "data" JSONB NOT NULL,
  "shared" BOOLEAN NOT NULL DEFAULT false,
  "fullView" BOOLEAN NOT NULL,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE UNIQUE INDEX "rrd_filter_templates_ownerId_fullView_name_key" ON "rrd_filter_templates"("ownerId","fullView","name");
CREATE INDEX "rrd_filter_templates_fullView_shared_idx" ON "rrd_filter_templates"("fullView","shared");
CREATE UNIQUE INDEX "rrd_filter_one_default" ON "rrd_filter_templates"("ownerId","fullView") WHERE "isDefault";
