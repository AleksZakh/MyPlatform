-- Interactive task pages and short deadline lists.
CREATE INDEX IF NOT EXISTS upts_screen_tasks_due ON work_tasks ("projectId", "dueDate" ASC NULLS LAST, id) WHERE "deletedAt" IS NULL;
CREATE INDEX IF NOT EXISTS upts_screen_assignee_due ON work_tasks ("assigneeId", "projectId", "dueDate" ASC NULLS LAST, id) WHERE "deletedAt" IS NULL;
CREATE INDEX IF NOT EXISTS upts_screen_history_status ON upts_historical_works ("contractId", "historicalState");
CREATE INDEX IF NOT EXISTS upts_screen_notification_task ON upts_notifications ("taskId", "createdAt" DESC);
