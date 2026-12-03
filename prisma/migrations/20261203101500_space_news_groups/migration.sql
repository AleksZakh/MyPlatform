BEGIN;
ALTER TABLE "space_news_posts" DROP CONSTRAINT "space_news_posts_audience_check";
ALTER TABLE "space_news_posts" ADD CONSTRAINT "space_news_posts_audience_check"
  CHECK ("audience" IN ('EMPLOYEES','ALL','DEPARTMENT','SPACE_GROUP'));
CREATE TABLE "space_news_group_targets" (
  "postId" INTEGER NOT NULL,
  "groupId" INTEGER NOT NULL,
  CONSTRAINT "space_news_group_targets_pkey" PRIMARY KEY ("postId", "groupId"),
  CONSTRAINT "space_news_group_targets_postId_fkey" FOREIGN KEY ("postId") REFERENCES "space_news_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "space_news_group_targets_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "space_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "space_news_group_targets_groupId_idx" ON "space_news_group_targets"("groupId");
COMMIT;
