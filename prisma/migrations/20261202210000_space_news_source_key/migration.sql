BEGIN;
-- Stable nullable key: existing posts and manual publications remain unchanged.
ALTER TABLE "space_news_posts" ADD COLUMN "sourceKey" VARCHAR(120);
CREATE UNIQUE INDEX "space_news_posts_sourceKey_key" ON "space_news_posts"("sourceKey");
COMMIT;
