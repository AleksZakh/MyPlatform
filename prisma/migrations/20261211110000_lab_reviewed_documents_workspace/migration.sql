-- RRD stage 1: add the resource only, without modifying existing resources or granting any permissions.
BEGIN;
INSERT INTO access_resources (key,name,description,type,"isActive","sortOrder","createdAt","updatedAt")
VALUES ('lab.reviewed-documents','Реестр рассмотренной документации','Лабораторный контроль — отдельное право просмотра каркаса реестра.','FEATURE',true,15,NOW(),NOW())
ON CONFLICT (key) DO NOTHING;
-- Inherit the ownership association (not the grants) of the existing laboratory registry.
INSERT INTO department_resources ("departmentId","resourceId","isOwner")
SELECT dr."departmentId", target.id, true
FROM department_resources dr
JOIN access_resources source ON source.id = dr."resourceId" AND source.key = 'lab.sampling-tests'
CROSS JOIN access_resources target
WHERE dr."isOwner" AND target.key = 'lab.reviewed-documents'
ON CONFLICT ("departmentId","resourceId") DO NOTHING;
COMMIT;
