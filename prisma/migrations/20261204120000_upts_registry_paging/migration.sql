-- Bounded registry queries, no changes to records or access grants.
CREATE INDEX IF NOT EXISTS "upts_registry_live_project_id" ON upts_contracts ("projectId",id DESC) WHERE "deletedAt" IS NULL;
CREATE INDEX IF NOT EXISTS "upts_registry_tasks_status" ON work_tasks ("uptsContractId",status) WHERE "deletedAt" IS NULL;
CREATE INDEX IF NOT EXISTS "upts_registry_todo_due" ON work_tasks ("uptsContractId","dueDate" ASC NULLS LAST,id) WHERE "deletedAt" IS NULL AND status='TODO';
CREATE INDEX IF NOT EXISTS "upts_registry_documents" ON work_project_files ("contractId","documentType") WHERE "deletedAt" IS NULL AND scope='SHARED';
CREATE INDEX IF NOT EXISTS "upts_registry_creators" ON audit_logs ("entityId",id) WHERE "entityType"='UptsContract' AND action='CREATE' AND (result='SUCCESS' OR result IS NULL);
