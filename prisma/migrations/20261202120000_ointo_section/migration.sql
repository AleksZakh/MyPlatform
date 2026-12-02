-- Register the empty OINTO workspace in the existing access matrix.
-- No new departments, tables, grants or changes to existing permissions.
INSERT INTO access_resources (key,name,description,type,"isActive","sortOrder","createdAt","updatedAt")
VALUES ('ointo.section','ОИНТО — просмотр раздела','Доступ к разделу «Отдел инженерно-технического обеспечения».','SECTION',true,900,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
ON CONFLICT (key) DO NOTHING;
