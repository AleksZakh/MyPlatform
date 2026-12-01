-- Additive migration; existing chat messages and preferences remain unchanged.
CREATE TABLE "chat_attachments" (
  "id" UUID NOT NULL,
  "messageId" INTEGER NOT NULL,
  "name" VARCHAR(240) NOT NULL,
  "size" INTEGER NOT NULL CHECK ("size" > 0 AND "size" <= 26214400),
  "sha256" VARCHAR(64) NOT NULL,
  "storageKey" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chat_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chat_attachments_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "chat_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "chat_attachments_messageId_key" ON "chat_attachments"("messageId");
CREATE UNIQUE INDEX "chat_attachments_storageKey_key" ON "chat_attachments"("storageKey");
CREATE INDEX "chat_attachments_createdAt_idx" ON "chat_attachments"("createdAt");
CREATE TABLE "chat_share_mail" (
  "messageId" INTEGER NOT NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  CONSTRAINT "chat_share_mail_pkey" PRIMARY KEY ("messageId"),
  CONSTRAINT "chat_share_mail_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "chat_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "chat_share_mail_createdAt_idx" ON "chat_share_mail"("createdAt");
