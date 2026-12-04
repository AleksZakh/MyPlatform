import { Prisma } from '@prisma/client';
import type { PlansPeriod } from '../../../shared/utils/diagnostic-plans-period';
import { PLAN_BATCH } from './plans-page';

/** First collect the matching IDs, then let Prisma hydrate this batch in the same snapshot. */
export async function worklistStructureIds(
  tx: Prisma.TransactionClient,
  terms: readonly string[],
  period: PlansPeriod,
  before: number | undefined,
): Promise<number[]> {
  const from = period.from;
  const to = period.to;
  const employee = terms.map(term => {
    const pattern = `%${term}%`;
    return Prisma.sql`(w."planExecutor" ILIKE ${pattern} OR w."factExecutor" ILIKE ${pattern})`;
  });
  const boundary = before === undefined ? Prisma.empty : Prisma.sql`AND w.id < ${before}`;
  const ids = await tx.$queryRaw<{id: number}[]>(Prisma.sql`
    SELECT w.id
    FROM diagnostic_structure_works AS w
    JOIN diagnostic_contract_structures AS cs
      ON (cs.id, cs."structureId") = (w."contractStructureId", w."structureId")
    JOIN diagnostic_contracts AS c ON c.id = cs."contractId"
    JOIN diagnostic_structures AS s ON s.id = cs."structureId"
    WHERE w."deletedAt" IS NULL AND w."tripId" IS NULL
      AND cs."deletedAt" IS NULL AND c."deletedAt" IS NULL AND s."deletedAt" IS NULL
      AND (${Prisma.join(employee, ' OR ')})
      AND (w.status <> 'completed' OR w."planFinish" >= ${from}::date
        OR (w."planStart" >= ${from}::date AND w."planFinish" IS NULL)
        OR (w."factStart" <= ${to}::date AND w."factFinish" >= ${from}::date)
        OR (w."factStart" BETWEEN ${from}::date AND ${to}::date AND w."factFinish" IS NULL)
        OR (w."factFinish" BETWEEN ${from}::date AND ${to}::date AND w."factStart" IS NULL))
      ${boundary}
    -- Same unique descending key, without encouraging a backwards PK scan for a rare match.
    ORDER BY (w.id + 0) DESC
    LIMIT ${PLAN_BATCH}
  `);
  return ids.map(row => row.id);
}
