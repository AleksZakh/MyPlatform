import { shortName } from '~~/shared/lab-reviewed-documents/registry';
import {createError} from 'h3';
import type {PrismaClient} from '@prisma/client';
import {normalizeReviewDate} from '~~/shared/lab-reviewed-documents/date';
import type {ReviewReport,ReportPeriod,ReportGroupKey,ReportGroupRow} from '~~/shared/lab-reviewed-documents/reporting';
const bad=(message:string):never=>{throw createError({statusCode:400,message,data:{message}})};
export function reportPeriod(q:Record<string,unknown>):ReportPeriod {
  function parse(v:unknown):string {
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return bad('Укажите обе даты периода.');
    const parsed=normalizeReviewDate(v.split('-').reverse().join('.'),0);if(!parsed)return bad('Некорректная дата периода.');return parsed.iso;
  }
  const dateFrom=parse(q.dateFrom),dateTo=parse(q.dateTo);if(dateFrom>dateTo)return bad('Начальная дата позже конечной.');
  return {dateFrom,dateTo};
}
type RawRow={kind:string;key:string;name:string;documents:bigint;recommended:bigint;notRecommended:bigint;components:bigint};
/** One parameterized aggregate statement: every metric sees the same snapshot. No document lists in memory. */
export async function reviewReport(db:PrismaClient,period:ReportPeriod):Promise<ReviewReport>{
  const rows=await db.$queryRaw<RawRow[]>`
    WITH filtered AS (
      SELECT id, status, "pendingReviewerId", "incomingDate", "documentTypeId", "objectId", "contractId", CASE WHEN "supplierId" IS NULL OR "supplierId" IN (SELECT id FROM lab_review_counterparties WHERE btrim(name) IN ('','-','—','–','−')) THEN "contractorId" ELSE "supplierId" END AS "supplierId", "contractorId"
      FROM lab_reviewed_documents WHERE "archivedAt" IS NULL
        AND "incomingDate" >= ${period.dateFrom}::date AND "incomingDate" <= ${period.dateTo}::date
    ), dimensions AS (
      SELECT 'total'::text AS kind, 'total'::text AS key, 'Всего'::text AS name, f.id, f.status, false AS component FROM filtered f
      UNION ALL SELECT 'month', to_char(f."incomingDate",'YYYY-MM'), to_char(f."incomingDate",'MM.YYYY'), f.id,f.status,false FROM filtered f
      UNION ALL SELECT 'types', t.id::text, t.code || ' — ' || t.name,f.id,f.status,false FROM filtered f JOIN lab_review_document_types t ON t.id=f."documentTypeId"
      UNION ALL SELECT 'objects', o.id::text,o.name,f.id,f.status,false FROM filtered f JOIN test_objects o ON o.id=f."objectId"
      UNION ALL SELECT 'objects', o.id::text,o.name,f.id,f.status,false FROM filtered f JOIN rrd_additional_objects a ON a."documentId"=f.id JOIN test_objects o ON o.id=a."objectId"
      UNION ALL SELECT 'contracts', COALESCE(c.id::text,'none'),COALESCE(c.number,'Без договора'),f.id,f.status,false FROM filtered f LEFT JOIN lab_review_contracts c ON c.id=f."contractId"
      UNION ALL SELECT 'suppliers', COALESCE(c.id::text,'none'),COALESCE(c.name,'Не указан'),f.id,f.status,false FROM filtered f LEFT JOIN lab_review_counterparties c ON c.id=f."supplierId"
      UNION ALL SELECT 'contractors', c.id::text,c.name,f.id,f.status,false FROM filtered f JOIN lab_review_counterparties c ON c.id=f."contractorId"
      UNION ALL SELECT 'reviewers', 'history:'||h.id::text,h.name,f.id,f.status,false FROM filtered f JOIN rrd_historical_reviewers h ON h.id=f."pendingReviewerId"
      UNION ALL SELECT 'reviewers', u.id::text,COALESCE(u."fullName",u.login,u.id::text),f.id,f.status,false FROM filtered f JOIN lab_reviewed_document_reviewers r ON r."documentId"=f.id JOIN app_users u ON u.id=r."userId"
      UNION ALL SELECT 'materials', m.id::text,m.name,f.id,f.status,true FROM filtered f JOIN lab_reviewed_document_materials l ON l."documentId"=f.id JOIN materials m ON m.id=l."materialId"
      UNION ALL SELECT 'manufacturers', m.id::text,m.name,f.id,f.status,true FROM filtered f JOIN lab_reviewed_document_materials l ON l."documentId"=f.id JOIN lab_review_counterparties m ON m.id=l."manufacturerId"
    )
    SELECT kind,key,name, COUNT(DISTINCT id) AS documents,
      COUNT(DISTINCT id) FILTER (WHERE status='RECOMMENDED') AS recommended,
      COUNT(DISTINCT id) FILTER (WHERE status='NOT_RECOMMENDED') AS "notRecommended",
      COUNT(*) FILTER (WHERE component) AS components
    FROM dimensions GROUP BY kind,key,name
    ORDER BY kind,documents DESC,key`;
  const groups:ReviewReport['groups']={month:[],types:[],objects:[],contracts:[],suppliers:[],contractors:[],reviewers:[],materials:[],manufacturers:[]};
  let totals={documents:0,recommended:0,notRecommended:0};
  for(const r of rows){const item:ReportGroupRow={key:r.key,name:r.kind==='reviewers'?shortName(r.name):r.name,documents:Number(r.documents),recommended:Number(r.recommended),notRecommended:Number(r.notRecommended),components:Number(r.components)};
    if(r.kind==='total'){totals={documents:item.documents,recommended:item.recommended,notRecommended:item.notRecommended};continue;}
    if(Object.hasOwn(groups,r.kind))groups[r.kind as ReportGroupKey].push(item);
  }
  groups.month.sort((a,b)=>a.key.localeCompare(b.key));
  return {period,totals,groups};
}
