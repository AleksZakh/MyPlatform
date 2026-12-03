-- UPTS uses central grants AND existing membership/project/assignee restrictions.
INSERT INTO access_resources (key,name,description,type,"isActive","sortOrder","createdAt","updatedAt") VALUES
('upts.objects','УПТС — объекты, работы и документы','Единые права реестра: объекты, работы, результаты и файлы. Дополнительно действуют ограничения команды объекта и исполнителя.','TABLE',true,710,NOW(),NOW()),
('upts.library','УПТС — библиотека работ','Работы, шаблоны и условия завершения.','TABLE',true,720,NOW(),NOW()),
('upts.reports','УПТС — отчёты и выгрузки','Формирование отчётов, шаблоны и выгрузка доступных данных.','TABLE',true,730,NOW(),NOW()),
('upts.event-journal','УПТС — журнал событий','Просмотр событий доступных объектов.','FEATURE',true,740,NOW(),NOW()),
('upts.trash','УПТС — корзина документов','Просмотр корзины и восстановление документов; дополнительно требуется удаление в реестре.','FEATURE',true,750,NOW(),NOW()),
('upts.access-admin','УПТС — управление доступом','Назначение прав только на ресурсы УПТС. Не даёт системных полномочий.','FEATURE',true,760,NOW(),NOW())
ON CONFLICT (key) DO NOTHING;

-- Preserve existing operational access of currently registered UPTS memberships.
INSERT INTO department_permissions ("departmentId","resourceId",action,"grantedByLogin","createdAt","updatedAt")
SELECT t.id,r.id,a.action::"AccessAction",'migration:upts-access',NOW(),NOW()
FROM departments t CROSS JOIN access_resources r CROSS JOIN (VALUES ('VIEW'),('CREATE'),('UPDATE'),('DELETE')) a(action)
WHERE t."isActive" AND (lower(trim(regexp_replace(t.name,'\s+',' ','g'))) IN ('уптс','upts','управление подготовки территории строительства') OR lower(trim(t.key))='upts') AND
(r.key IN ('upts.objects','upts.reports') OR (r.key IN ('upts.library','upts.event-journal','upts.trash') AND a.action='VIEW'))
ON CONFLICT DO NOTHING;

-- Preserve existing operational access of currently registered UPTS memberships.
INSERT INTO space_group_permissions ("groupId","resourceId",action,"grantedByLogin","createdAt","updatedAt")
SELECT t.id,r.id,a.action::"AccessAction",'migration:upts-access',NOW(),NOW()
FROM space_groups t CROSS JOIN access_resources r CROSS JOIN (VALUES ('VIEW'),('CREATE'),('UPDATE'),('DELETE')) a(action)
WHERE t."isActive" AND lower(trim(regexp_replace(t.name,'\s+',' ','g'))) IN ('уптс','upts','управление подготовки территории строительства') AND
(r.key IN ('upts.objects','upts.reports') OR (r.key IN ('upts.library','upts.event-journal','upts.trash') AND a.action='VIEW'))
ON CONFLICT DO NOTHING;

-- Preserve existing operational access of currently registered UPTS memberships.
INSERT INTO domain_group_permissions ("domainGroupId","resourceId",action,"grantedByLogin","createdAt","updatedAt")
SELECT t.id,r.id,a.action::"AccessAction",'migration:upts-access',NOW(),NOW()
FROM domain_groups t CROSS JOIN access_resources r CROSS JOIN (VALUES ('VIEW'),('CREATE'),('UPDATE'),('DELETE')) a(action)
WHERE t."isActive" AND lower(trim(regexp_replace(t.name,'\s+',' ','g'))) IN ('уптс','upts','управление подготовки территории строительства') AND
(r.key IN ('upts.objects','upts.reports') OR (r.key IN ('upts.library','upts.event-journal','upts.trash') AND a.action='VIEW'))
ON CONFLICT DO NOTHING;

INSERT INTO user_permissions ("userId","resourceId",action,"grantedByLogin","createdAt","updatedAt")
SELECT p."userId",r.id,a.action::"AccessAction",'migration:upts-access',NOW(),NOW()
FROM user_permissions p JOIN access_resources old ON old.id=p."resourceId" AND old.key='projects.shared' AND old."isActive"
CROSS JOIN access_resources r CROSS JOIN (VALUES ('VIEW'),('CREATE'),('UPDATE')) a(action)
WHERE p.action='UPDATE' AND r.key='upts.library' ON CONFLICT DO NOTHING;

INSERT INTO department_permissions ("departmentId","resourceId",action,"grantedByLogin","createdAt","updatedAt")
SELECT p."departmentId",r.id,a.action::"AccessAction",'migration:upts-access',NOW(),NOW()
FROM department_permissions p JOIN access_resources old ON old.id=p."resourceId" AND old.key='projects.shared' AND old."isActive"
CROSS JOIN access_resources r CROSS JOIN (VALUES ('VIEW'),('CREATE'),('UPDATE')) a(action)
WHERE p.action='UPDATE' AND r.key='upts.library' ON CONFLICT DO NOTHING;

INSERT INTO space_group_permissions ("groupId","resourceId",action,"grantedByLogin","createdAt","updatedAt")
SELECT p."groupId",r.id,a.action::"AccessAction",'migration:upts-access',NOW(),NOW()
FROM space_group_permissions p JOIN access_resources old ON old.id=p."resourceId" AND old.key='projects.shared' AND old."isActive"
CROSS JOIN access_resources r CROSS JOIN (VALUES ('VIEW'),('CREATE'),('UPDATE')) a(action)
WHERE p.action='UPDATE' AND r.key='upts.library' ON CONFLICT DO NOTHING;

INSERT INTO domain_group_permissions ("domainGroupId","resourceId",action,"grantedByLogin","createdAt","updatedAt")
SELECT p."domainGroupId",r.id,a.action::"AccessAction",'migration:upts-access',NOW(),NOW()
FROM domain_group_permissions p JOIN access_resources old ON old.id=p."resourceId" AND old.key='projects.shared' AND old."isActive"
CROSS JOIN access_resources r CROSS JOIN (VALUES ('VIEW'),('CREATE'),('UPDATE')) a(action)
WHERE p.action='UPDATE' AND r.key='upts.library' ON CONFLICT DO NOTHING;

-- Keep personal denials of the old editing permission effective for migrated library edits.
INSERT INTO user_permission_denials ("userId","resourceId",action)
SELECT d."userId",r.id,a.action::"AccessAction" FROM user_permission_denials d
JOIN access_resources old ON old.id=d."resourceId" AND old.key='projects.shared'
CROSS JOIN access_resources r CROSS JOIN (VALUES ('CREATE'),('UPDATE')) a(action)
WHERE d.action IN ('VIEW','UPDATE') AND r.key='upts.library' ON CONFLICT DO NOTHING;
INSERT INTO department_resources ("departmentId","resourceId","isOwner")
SELECT d.id,r.id,true FROM departments d CROSS JOIN access_resources r
WHERE d."isActive" AND (lower(trim(d.key))='upts' OR lower(trim(regexp_replace(d.name,'\s+',' ','g'))) IN ('уптс','управление подготовки территории строительства'))
AND r.key LIKE 'upts.%' ON CONFLICT DO NOTHING;
