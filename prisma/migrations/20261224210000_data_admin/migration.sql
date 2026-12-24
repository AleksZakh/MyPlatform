BEGIN;
CREATE TABLE "data_match_rules" (
 "id" SERIAL PRIMARY KEY, "scope" VARCHAR(180) NOT NULL, "term" VARCHAR(64) NOT NULL,
 "expansion" VARCHAR(180) NOT NULL, "revision" INTEGER NOT NULL DEFAULT 1,
 "actor" INTEGER, "changedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK (length(btrim("term")) > 0 AND length(btrim("expansion")) > 0)
);
CREATE UNIQUE INDEX "data_match_rules_scope_term_key" ON "data_match_rules"("scope","term");
CREATE TABLE "data_match_exclusions" (
 "id" SERIAL PRIMARY KEY, "scope" VARCHAR(180) NOT NULL, "a" VARCHAR(180) NOT NULL, "b" VARCHAR(180) NOT NULL,
 "stamp" VARCHAR(64) NOT NULL, "actor" INTEGER NOT NULL, "login" VARCHAR(255) NOT NULL,
 "changedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "revision" INTEGER NOT NULL DEFAULT 1,
 CHECK ("a" <> "b")
);
CREATE UNIQUE INDEX "data_match_exclusions_scope_a_b_key" ON "data_match_exclusions"("scope","a","b");
INSERT INTO data_match_rules(scope,term,expansion) VALUES
('*','а д','автомобильная дорога'),('*','автодор','автомобильная дорога'),
('*','автодорога','автомобильная дорога'),('*','автодороги','автомобильная дорога'),
('*','автомобильной дороги','автомобильная дорога'),('*','автомобильной дороге','автомобильная дорога'),
('*','кр','капитальный ремонт'),('*','рек','реконструкция'),('*','реконстр','реконструкция'),
('*','стр','строительство'),('*','абз','асфальтобетонный завод'),('*','жби','железобетонные изделия'),
('*','фр','фракция'),('*','обл','область'),('*','р н','район'),('*','пк','пусковой комплекс');
COMMIT;
