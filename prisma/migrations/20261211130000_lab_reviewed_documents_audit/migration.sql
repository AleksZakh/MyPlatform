-- Dedicated RRD audit permission. Existing permissions and data remain unchanged.
BEGIN;
INSERT INTO access_resources (key,name,description,type,"isActive","sortOrder","createdAt","updatedAt")
VALUES ('lab.reviewed-documents.audit','РРД — журнал событий','Просмотр журнала РРД. Назначается отдельно администраторам РРД.','FEATURE',true,16,NOW(),NOW())
ON CONFLICT (key) DO NOTHING;
INSERT INTO department_resources ("departmentId","resourceId","isOwner")
SELECT dr."departmentId", target.id, true
FROM department_resources dr
JOIN access_resources source ON source.id=dr."resourceId" AND source.key='lab.reviewed-documents'
CROSS JOIN access_resources target
WHERE dr."isOwner" AND target.key='lab.reviewed-documents.audit'
ON CONFLICT ("departmentId","resourceId") DO NOTHING;
COMMIT;
