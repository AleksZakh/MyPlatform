BEGIN;
CREATE TABLE public.ointo_metrology_digests (
  id UUID PRIMARY KEY,
  "recipientId" INTEGER NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "day" DATE NOT NULL,
  items JSONB NOT NULL CHECK (jsonb_typeof(items)='array' AND jsonb_array_length(items)>0),
  "readAt" TIMESTAMPTZ(3),
  "mailState" VARCHAR(20) NOT NULL CHECK ("mailState" IN
   ('PENDING','SENDING','SENT','UNKNOWN','REJECTED','DISABLED','OPT_OUT','NO_ADDRESS','CANCELLED','EXPIRED','NOT_CONFIGURED')),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ointo_digest_user_day" ON public.ointo_metrology_digests("recipientId","day");
CREATE INDEX "ointo_digest_day_state" ON public.ointo_metrology_digests("day","mailState");
COMMIT;
