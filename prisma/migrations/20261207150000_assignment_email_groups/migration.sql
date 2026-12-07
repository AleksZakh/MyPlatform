CREATE TABLE public.assignment_email_batches (
 id BIGSERIAL PRIMARY KEY,
 source TEXT NOT NULL,
 operation_key TEXT NOT NULL,
 recipient_id INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending',
 detail TEXT NOT NULL DEFAULT '',
 attempts INTEGER NOT NULL DEFAULT 0,
 available_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 changed_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(source,operation_key,recipient_id)
);
CREATE INDEX assignment_email_batches_ready ON public.assignment_email_batches(state,available_at,id);
CREATE TABLE public.assignment_email_items (
 id BIGSERIAL PRIMARY KEY,
 batch_id BIGINT NOT NULL REFERENCES public.assignment_email_batches(id),
 task_id INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending',
 UNIQUE(batch_id,task_id)
);
CREATE INDEX assignment_email_items_task ON public.assignment_email_items(task_id,state);
CREATE FUNCTION public.space_assignment_email_batch(origin TEXT, recipient INTEGER) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE batch BIGINT;
BEGIN
 INSERT INTO public.assignment_email_batches(source,operation_key,recipient_id)
 VALUES(origin,txid_current()::text,recipient)
 ON CONFLICT(source,operation_key,recipient_id) DO UPDATE SET recipient_id=EXCLUDED.recipient_id
 RETURNING id INTO batch;
 RETURN batch;
END $$;
CREATE FUNCTION public.space_queue_task_assignment_email() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE batch BIGINT;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD."assigneeId" IS NOT DISTINCT FROM NEW."assigneeId" THEN RETURN NEW; END IF;
  UPDATE public.assignment_email_items SET state='cancelled' WHERE task_id=NEW.id AND state='pending';
 END IF;
 -- UPTS has its own durable notices and must not receive a second email.
 IF NEW."assigneeId" IS NULL OR NEW."uptsContractId" IS NOT NULL OR NEW."deletedAt" IS NOT NULL
    OR NEW.status IN ('DONE','CANCELLED') THEN RETURN NEW; END IF;
 batch:=public.space_assignment_email_batch('work',NEW."assigneeId");
 INSERT INTO public.assignment_email_items(batch_id,task_id) VALUES(batch,NEW.id) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER space_task_assignment_email AFTER INSERT OR UPDATE OF "assigneeId" ON public.work_tasks
 FOR EACH ROW EXECUTE FUNCTION public.space_queue_task_assignment_email();

-- ODIS keeps its existing queue, assignment versions, cancellations and reminders.
-- Only newly inserted assignment notifications join a transaction/recipient group.
DO $$ BEGIN
 IF to_regclass('odis.mail') IS NOT NULL THEN
  ALTER TABLE odis.mail ADD COLUMN email_batch_id BIGINT REFERENCES public.assignment_email_batches(id);
  CREATE INDEX odis_mail_email_batch ON odis.mail(email_batch_id);
 END IF;
END $$;
CREATE FUNCTION public.space_group_odis_assignment_email() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.reason='assigned' THEN
  NEW.email_batch_id:=public.space_assignment_email_batch('odis',NEW.employee);
  -- Older workers must not send these members individually during activation.
  NEW.available_at:='infinity'::timestamp;
 END IF;
 RETURN NEW;
END $$;
DO $$ BEGIN
 IF to_regclass('odis.mail') IS NOT NULL THEN
  CREATE TRIGGER space_odis_assignment_email BEFORE INSERT ON odis.mail
   FOR EACH ROW EXECUTE FUNCTION public.space_group_odis_assignment_email();
 END IF;
END $$;
