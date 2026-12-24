import { Prisma } from '@prisma/client';
import type { ReviewLookup } from '~~/shared/lab-reviewed-documents/create';

type Scope = {objectId?:number;contractorId?:number;supplierId?:number;typeId?:number;materialId?:number;manufacturerId?:number;all:boolean};
type Choice = {id:number;name:string;hint:string};
const sql=Prisma.sql;
const optional=(v:number|undefined,field:Prisma.Sql)=>v?sql` AND ${field}=${v}::int`:Prisma.empty;

// Use the same document for all participant predicates and the same line for both components.
// Return null when no evidence exists. The caller then offers the full reference list.
export async function historyChoices(db:Prisma.TransactionClient,kind:ReviewLookup,search:string,page:number,f:Scope){
  const obj=f.objectId, sup=f.supplierId, contractor=f.contractorId;
  const suppliers=kind==='suppliers', contractors=kind==='contractors', material=kind==='materials', maker=kind==='manufacturers';
  if(f.all || (!suppliers&&!contractors&&!material&&!maker))return null;
  if((suppliers||contractors)&&!obj)return null;
  if((material||maker)&&!obj&&!sup&&!f.typeId&&!f.materialId&&!f.manufacturerId)return null;
  const supplier=sql`CASE WHEN d."supplierId" IS NULL OR d."supplierId" IN (SELECT id FROM lab_review_counterparties WHERE btrim(name) IN ('','-','—','–','−')) THEN d."contractorId" ELSE d."supplierId" END`;
  const item=material?sql`l."materialId"`:maker?sql`l."manufacturerId"`:suppliers?supplier:sql`d."contractorId"`;
  const role=material?sql`o."deletedAt" IS NULL`:sql`o."isActive" AND ${maker?sql`o."isManufacturer"`:sql`(o."isSupplier" OR o."isContractor") AND btrim(o.name) NOT IN ('','-','—','–','−')`}`;
  const atObject=obj?sql`(d."objectId"=${obj}::int OR d.id IN
    (SELECT "documentId" FROM rrd_additional_objects WHERE "objectId"=${obj}::int))`:sql`false`;
  const filters=material||maker?sql`
      AND d.status='RECOMMENDED'
      ${optional(sup,supplier)}
      ${optional(f.typeId,sql`d."documentTypeId"`)}
      ${optional(material?f.manufacturerId:f.materialId,material?sql`l."manufacturerId"`:sql`l."materialId"`)}
      ${!sup&&!f.typeId&&!f.materialId&&!f.manufacturerId?sql`AND ${atObject}`:Prisma.empty}`
    :sql`AND ${atObject} ${optional(suppliers?contractor:undefined,sql`d."contractorId"`)}`;
  const settings=material||!obj||(maker&&!!(sup||f.materialId))||(suppliers&&!!contractor)?Prisma.empty:sql`
    UNION ALL SELECT p."organizationId",0,0,NULL FROM rrd_object_preferences p
    WHERE p."objectId"=${obj}::int AND p.role=${kind} AND NOT p.hidden`;
  const exclude=material||!obj?Prisma.empty:sql`AND NOT EXISTS(SELECT 1 FROM rrd_object_preferences p
    WHERE p."objectId"=${obj}::int AND p.role=${kind} AND p.hidden AND p."organizationId"=o.id)`;
  const searchClause=search?sql`AND (strpos(lower(o.name),lower(${search}))>0 ${material?Prisma.empty:sql`OR EXISTS
    (SELECT 1 FROM rrd_org_aliases a WHERE a."organizationId"=o.id AND strpos(lower(a.alias),lower(${search}))>0)`})`:Prisma.empty;
  const rows=await db.$queryRaw<Choice[]>(sql`
    WITH seen AS (
      SELECT ${item} id,
        min(CASE WHEN ${atObject} THEN
              CASE WHEN d."contractorId"=${contractor??null}::int THEN 1 ELSE 2 END ELSE 3 END) priority,
        count(DISTINCT d.id) uses,max(d."incomingDate") last_use
      FROM lab_reviewed_documents d
      ${material||maker?sql`JOIN lab_reviewed_document_materials l ON l."documentId"=d.id`:Prisma.empty}
      WHERE d."archivedAt" IS NULL AND ${item} IS NOT NULL ${filters}
      GROUP BY ${item} ${settings}
    )
    SELECT o.id,o.name,CASE min(s.priority) WHEN 0 THEN 'Закреплено' WHEN 3 THEN 'В других записях' ELSE 'На объекте' END hint
    FROM seen s JOIN ${material?sql`materials`:sql`lab_review_counterparties`} o ON o.id=s.id
    WHERE ${role} ${exclude} ${searchClause}
    GROUP BY o.id,o.name
    ORDER BY min(s.priority),sum(s.uses) DESC,max(s.last_use) DESC NULLS LAST,o.name,o.id LIMIT 26 OFFSET ${(page-1)*25}`);
  if(!rows.length&&page===1)return null;
  return {rows:rows.slice(0,25),hasNext:rows.length>25,filtered:true};
}
