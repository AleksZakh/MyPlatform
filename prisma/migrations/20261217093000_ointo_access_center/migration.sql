-- Stable resource keys and IDs. Do not create grants or change enabled flags.
BEGIN;
UPDATE access_resources
   SET name = regexp_replace(name, '[Оо][Ии][Нн][Тт][Оо]', 'ОИТО', 'g'),
       description = regexp_replace(description, '[Оо][Ии][Нн][Тт][Оо]', 'ОИТО', 'g'),
       "updatedAt" = CURRENT_TIMESTAMP
 WHERE key IN ('ointo.section','ointo.registry','ointo.dictionaries','ointo.access-admin')
   AND (name ~ '[Оо][Ии][Нн][Тт][Оо]' OR description ~ '[Оо][Ии][Нн][Тт][Оо]');
INSERT INTO access_resources (key,name,description,type,"isActive","sortOrder","createdAt","updatedAt")
VALUES ('ointo.access-admin','ОИТО — управление доступом','Назначение прав на ресурсы ОИТО без системных полномочий.','FEATURE',true,903,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
ON CONFLICT (key) DO NOTHING;
COMMIT;
