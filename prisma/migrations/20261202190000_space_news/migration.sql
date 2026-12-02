BEGIN;
CREATE TABLE "space_news_posts" (
  "id" SERIAL PRIMARY KEY,
  "title" VARCHAR(180) NOT NULL,
  "summary" VARCHAR(500) NOT NULL DEFAULT '',
  "body" TEXT NOT NULL,
  "category" VARCHAR(24) NOT NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
  "audience" VARCHAR(16) NOT NULL DEFAULT 'EMPLOYEES',
  "departmentId" INTEGER,
  "isPinned" BOOLEAN NOT NULL DEFAULT false,
  "publishAt" TIMESTAMP(3),
  "authorId" INTEGER,
  "editorId" INTEGER,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "space_news_posts_category_check" CHECK ("category" IN ('UPDATE','COMPANY','ANNOUNCEMENT','MAINTENANCE','IMPORTANT')),
  CONSTRAINT "space_news_posts_status_check" CHECK ("status" IN ('DRAFT','PUBLISHED','ARCHIVED')),
  CONSTRAINT "space_news_posts_audience_check" CHECK ("audience" IN ('EMPLOYEES','ALL','DEPARTMENT')),
  CONSTRAINT "space_news_posts_publish_check" CHECK ("status" <> 'PUBLISHED' OR "publishAt" IS NOT NULL),
  CONSTRAINT "space_news_posts_target_check" CHECK ("audience" = 'DEPARTMENT' OR "departmentId" IS NULL),
  CONSTRAINT "space_news_posts_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "space_news_posts_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "app_users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "space_news_posts_editorId_fkey" FOREIGN KEY ("editorId") REFERENCES "app_users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "space_news_posts_status_publishAt_isPinned_idx" ON "space_news_posts"("status", "publishAt", "isPinned");
CREATE INDEX "space_news_posts_departmentId_idx" ON "space_news_posts"("departmentId");
CREATE TABLE "space_news_reads" (
  "postId" INTEGER NOT NULL,
  "userId" INTEGER NOT NULL,
  "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "space_news_reads_pkey" PRIMARY KEY ("postId", "userId"),
  CONSTRAINT "space_news_reads_postId_fkey" FOREIGN KEY ("postId") REFERENCES "space_news_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "space_news_reads_userId_fkey" FOREIGN KEY ("userId") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "space_news_reads_userId_idx" ON "space_news_reads"("userId");
COMMIT;
