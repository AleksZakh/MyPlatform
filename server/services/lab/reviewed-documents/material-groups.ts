import {Prisma, type PrismaClient} from '@prisma/client'

/** One bounded lookup for a page of materials, including imported documents. */
export async function materialGroups(db:PrismaClient, ids:number[]) {
  const result=new Map<number,string>()
  if(!ids.length)return result
  const rows=await db.$queryRaw<{id:number; label:string}[]>(Prisma.sql`
    WITH kinds AS (
      SELECT "materialId", "documentTypeId" FROM lab_review_type_materials
        WHERE "materialId" IN (${Prisma.join(ids)})
      UNION
      SELECT m."materialId", d."documentTypeId" FROM lab_reviewed_document_materials m
        JOIN lab_reviewed_documents d ON m."documentId"=d.id
        WHERE m."materialId" IN (${Prisma.join(ids)}) AND d."archivedAt" IS NULL
    )
    SELECT k."materialId" AS id,
      CASE WHEN count(*)=1 THEN min(t.code || ' · ' || t.name)
           ELSE 'Виды документов · ' || string_agg(t.code, ', ' ORDER BY t.code) END AS label
    FROM kinds k JOIN lab_review_document_types t ON t.id=k."documentTypeId"
    GROUP BY k."materialId"`)
  for(const r of rows)result.set(r.id,r.label)
  return result
}
