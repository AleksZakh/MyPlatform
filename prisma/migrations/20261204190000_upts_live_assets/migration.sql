-- Reuse existing physical objects from normalized import. No new cadastral identities.
-- Existing manually maintained project links and readiness are never overwritten.
INSERT INTO upts_project_objects ("projectId","objectId",cadastral,rights,restrictions,documents,handover)
SELECT DISTINCT c."projectId",co."objectId",'UNKNOWN','UNKNOWN','UNKNOWN','UNKNOWN','UNKNOWN'
FROM upts_case_objects co
JOIN upts_contracts c ON c.id=co."contractId"
JOIN upts_projects p ON p."projectId"=c."projectId"
WHERE c."deletedAt" IS NULL AND NOT p."isDemo"
ON CONFLICT ("projectId","objectId") DO NOTHING;
CREATE INDEX IF NOT EXISTS upts_assets_project_page ON upts_project_objects ("projectId",id);
CREATE INDEX IF NOT EXISTS upts_assets_object_case ON upts_case_objects ("objectId","contractId");
