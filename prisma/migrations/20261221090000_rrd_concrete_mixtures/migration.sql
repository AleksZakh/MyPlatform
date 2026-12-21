-- No backfill. The catalogue is advisory and is not a foreign key for past reviews.
BEGIN;
CREATE TABLE "rrd_concrete_values" (
    "id" SERIAL PRIMARY KEY,
    "axis" VARCHAR(2) NOT NULL,
    "value" DECIMAL(7,3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "rrd_concrete_value_range" CHECK (
        ("axis" = 'B' AND "value" BETWEEN 3.5 AND 100)
        OR (trunc("value") = "value" AND (
            ("axis" = 'P' AND "value" BETWEEN 1 AND 5)
            OR ("axis" = 'F1' AND "value" BETWEEN 50 AND 1000)
            OR ("axis" = 'F2' AND "value" BETWEEN 100 AND 300)
            OR ("axis" = 'W' AND "value" BETWEEN 2 AND 20)
        ))
    )
);
CREATE UNIQUE INDEX "rrd_concrete_value_pair" ON "rrd_concrete_values" ("axis","value");

CREATE TABLE "rrd_concrete_specs" (
    "documentId" INTEGER PRIMARY KEY,
    "kind" VARCHAR(3) NOT NULL CHECK ("kind" IN ('БСТ','БСМ')),
    "strength" DECIMAL(7,3) NOT NULL CHECK ("strength" >= 0),
    "mobility" INTEGER NOT NULL CHECK ("mobility" >= 0),
    "method" INTEGER,
    "frost" INTEGER,
    "water" INTEGER,
    CONSTRAINT "rrd_concrete_complete" CHECK (
      ("method" IS NULL AND "frost" IS NULL AND "water" IS NULL)
      OR ("method" IS NOT NULL AND "method" IN (1,2) AND "frost" IS NOT NULL
          AND "frost" >= 0 AND "water" IS NOT NULL AND "water" >= 0)
    ),
    CONSTRAINT "rrd_concrete_doc_fk" FOREIGN KEY ("documentId")
        REFERENCES "lab_reviewed_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Preliminary series. The lab can edit list 11 without rewriting documents.
INSERT INTO "rrd_concrete_values" ("axis","value") VALUES
    ('B',3.5), ('B',5), ('B',7.5), ('B',10), ('B',12.5), ('B',15), ('B',20), ('B',22.5), ('B',25), ('B',27.5), ('B',30), ('B',35), ('B',40), ('B',45), ('B',50), ('B',55), ('B',60), ('B',65), ('B',70), ('B',75), ('B',80), ('B',85), ('B',90), ('B',95), ('B',100),
    ('P',1), ('P',2), ('P',3), ('P',4), ('P',5),
    ('F1',50), ('F1',75), ('F1',100), ('F1',150), ('F1',200), ('F1',300), ('F1',400), ('F1',500), ('F1',600), ('F1',800), ('F1',1000),
    ('F2',100), ('F2',150), ('F2',200), ('F2',300),
    ('W',2), ('W',4), ('W',6), ('W',8), ('W',10), ('W',12), ('W',14), ('W',16), ('W',18), ('W',20);
COMMIT;
