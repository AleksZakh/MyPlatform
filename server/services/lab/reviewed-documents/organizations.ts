import { Prisma } from '@prisma/client'
import type { Organization, RoleFilter, Source } from '~~/shared/lab-reviewed-documents/organizations'
import { manufacturerUsageInclude } from '../manufacturer-usage'

type Options={page:number;pageSize:number;search:string;role:RoleFilter;desc:boolean}
type Entry=Omit<Organization,'sources'|'updatedAt'> & {stamp:Date|null; total:number}
const sql=Prisma.sql

// The canonical party is the owner of its primary and secondary manufacturer IDs.
// A manufacturer added by incoming control since migration is visible independently
// until explicitly linked. Names and numeric IDs from different tables are not keys.
export async function organizationPage(db:Prisma.TransactionClient,{page,pageSize,search,role,desc}:Options) {
  const roleFilter=role==='supplier'?sql`c."isSupplier"`:role==='contractor'?sql`c."isContractor"`:role==='manufacturer'?sql`c."isManufacturer"`:sql`true`
  const filterSources=search?sql`matched AS (
    SELECT id FROM manufacturers WHERE "deletedAt" IS NULL
    AND strpos(lower(concat_ws(' ',name,note)),lower(${search}))>0
  ),`:Prisma.empty
  const match=search?sql`AND (
      strpos(lower(c.name),lower(${search}))>0 OR
      c.id IN (SELECT "organizationId" FROM rrd_org_aliases WHERE strpos(lower(alias),lower(${search}))>0) OR
      c."manufacturerId" IN (SELECT id FROM matched) OR
      c.id IN (SELECT s."organizationId" FROM rrd_secondary_manufacturers s JOIN matched m ON m.id=s."manufacturerId")
    )`:Prisma.empty
  const unlinked=role==='all'||role==='manufacturer'?sql`
    UNION ALL
    SELECT NULL::int,m.name,true,false,false,true,m.id,NULL::timestamptz
      FROM manufacturers m WHERE m."deletedAt" IS NULL
      AND NOT EXISTS(SELECT FROM lab_review_counterparties cp WHERE cp."manufacturerId"=m.id)
      AND NOT EXISTS(SELECT FROM rrd_secondary_manufacturers s WHERE s."manufacturerId"=m.id)
      ${search?sql`AND m.id IN (SELECT id FROM matched)`:Prisma.empty}`:Prisma.empty
  const entries=await db.$queryRaw<Entry[]>(sql`
    WITH ${filterSources} directory AS (
      SELECT c.id,c.name,c."isActive",c."isSupplier",c."isContractor",c."isManufacturer",c."manufacturerId",c."updatedAt" stamp
      FROM lab_review_counterparties c WHERE ${roleFilter} ${match}
      ${unlinked}
    )
    SELECT *, (count(*) OVER())::int AS total FROM directory
    ORDER BY lower(name) ${desc?sql`DESC`:sql`ASC`},id NULLS LAST,"manufacturerId"
    LIMIT ${pageSize} OFFSET ${(page-1)*pageSize}`)
  if(!entries.length)return {rows:[],total:0}
  const primary=entries.flatMap(r=>r.manufacturerId?[r.manufacturerId]:[])
  const ids=entries.flatMap(r=>r.id?[r.id]:[])
  // Apply the same receipt predicate as the soft-delete check. Fetch only the current page.
  const makers=await db.manufacturer.findMany({
    where:{deletedAt:null,OR:[{id:{in:primary}},{secondaryRrdSource:{is:{organizationId:{in:ids}}}}]},
    orderBy:[{name:'asc'},{id:'asc'}],
    select:{id:true,name:true,note:true,secondaryRrdSource:{select:{organizationId:true}},...manufacturerUsageInclude}
  })
  const direct=new Map<number,Source>(),secondary=new Map<number,Source[]>()
  for(const m of makers){
    const source={id:m.id,name:m.name,note:m.note,receipts:m._count.receipts}
    const owner=m.secondaryRrdSource?.organizationId
    if(owner){const list=secondary.get(owner)??[];list.push(source);secondary.set(owner,list)}
    else direct.set(m.id,source)
  }
  const rows:Organization[]=entries.map(({total:_total,stamp,...r})=>{
    const main=r.manufacturerId?direct.get(r.manufacturerId):null
    return {...r,updatedAt:stamp?.toISOString()??null,sources:[...(main?[main]:[]),...(r.id?secondary.get(r.id)??[]:[])]}
  })
  return {rows,total:entries[0]!.total}
}
