import { Prisma } from '@prisma/client'
import { prisma } from '../../utils/prisma'
import type { ScheduleRow } from '../../../shared/ointo-schedule'

// One snapshot, one row per current schedule. An explicit empty date on the latest
// record must not resurrect an earlier deadline or the initial planned date.
export function schedulesForDay(today:string,ids?:number[]){
  if(ids && !ids.length)return Promise.resolve([])
  const filter=ids?Prisma.sql`AND s.id IN (${Prisma.join(ids)})`:Prisma.empty
  return prisma.$queryRaw<ScheduleRow[]>`
    SELECT s.id,s."assetId",c.name,a."equipmentCode",a."serialNumber",b."inventoryNumber",
      s."typeId",t.name AS type,s."intervalMonths",s."isSuspended" AS suspended,
      to_char(r."performedDate",'YYYY-MM-DD') AS performed,
      to_char(CASE WHEN s."isSuspended" THEN NULL WHEN r.id IS NULL THEN s."initialDueDate"
                   ELSE r."nextDueDate" END,'YYYY-MM-DD') AS due,
      r."referenceNumber" AS reference,
      (SELECT count(*)::int FROM public.ointo_maintenance_documents x WHERE x."recordId"=r.id) AS linked,
      sa."molId",sa."holderId",COALESCE(NULLIF(m."fullName",''),m.login) AS mol,
      CASE WHEN btrim(COALESCE(od.name,d.name)) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО'
        WHEN od.code IN ('LEGACY-DEPT-329844F06CE314A0CC383D7F','LEGACY-TERR-329844F06CE314A0CC383D7F')
          AND btrim(od.name) ~ '^[Оо][Ии][Тт][Оо]$' THEN 'ОИТО (архив, уточнить)'
        ELSE COALESCE(od.name,d.name) END AS department,
      CASE WHEN btrim(tr.name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО'
        WHEN tr.code IN ('LEGACY-DEPT-329844F06CE314A0CC383D7F','LEGACY-TERR-329844F06CE314A0CC383D7F')
          AND btrim(tr.name) ~ '^[Оо][Ии][Тт][Оо]$' THEN 'ОИТО (архив, уточнить)'
        ELSE tr.name END AS territory
    FROM public.ointo_maintenance_schedules s
    JOIN public.ointo_maintenance_types t ON t.id=s."typeId"
    JOIN public.ointo_assets a ON a.id=s."assetId"
    JOIN public.ointo_catalog_items c ON c.id=a."catalogItemId"
    LEFT JOIN public.ointo_accounting_assets b ON b.id=a."accountingAssetId"
    LEFT JOIN public.ointo_asset_assignments sa ON sa."assetId"=a.id AND sa."endedAt" IS NULL
    LEFT JOIN public.departments d ON d.id=sa."departmentId"
    LEFT JOIN public.ointo_org_departments od ON od.id=sa."orgDepartmentId"
    LEFT JOIN public.ointo_territories tr ON tr.id=sa."territoryId"
    LEFT JOIN public.app_users m ON m.id=sa."molId"
    LEFT JOIN LATERAL (
      SELECT e.id,e."referenceNumber",e."performedDate",e."nextDueDate"
        FROM public.ointo_maintenance_records e WHERE e."scheduleId"=s.id
        AND NOT EXISTS(SELECT 1 FROM public.ointo_maintenance_records newer WHERE newer."supersedesId"=e.id)
        ORDER BY e."performedDate" DESC,e.id DESC LIMIT 1
    ) r ON TRUE
    WHERE s."effectiveFrom"<=${today}::date AND (s."effectiveTo" IS NULL OR s."effectiveTo">${today}::date) ${filter}`
}
