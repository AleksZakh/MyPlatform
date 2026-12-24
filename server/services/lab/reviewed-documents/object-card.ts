import { shortName } from '~~/shared/lab-reviewed-documents/registry';
import {Prisma} from '@prisma/client';
import {createError} from 'h3';

const sql=Prisma.sql;
export const partyRoles=['contractors','suppliers','manufacturers'] as const;
export const sections=[...partyRoles,'contracts','components','layers','reviewers','documents'] as const;
export type Section=typeof sections[number];
type Line={id:number;name:string;detail:string|null;count:number;pinned:boolean;hidden:boolean};
export async function objectCard(db:Prisma.TransactionClient,id:number,section:Section,page:number,search:string,focus?:{kind:Section;id:number}){
  const object=await db.testObject.findFirst({where:{id,deletedAt:null},select:{id:true,name:true}});
  if(!object)throw createError({statusCode:404,message:'Объект недоступен.'});
  const scope=sql`SELECT id,"pendingReviewerId","objectId","contractId","contractorId",CASE WHEN "supplierId" IS NULL OR "supplierId" IN (SELECT id FROM lab_review_counterparties WHERE btrim(name) IN ('','-','—','–','−')) THEN "contractorId" ELSE "supplierId" END AS "supplierId","incomingDate","incomingNumber","sequenceNumber",
    "constructionLayerId","constructionLayerText","mixtureDescription","compositionNumber",status,"documentTypeId" FROM lab_reviewed_documents
    WHERE ("objectId"=${id}::int OR id IN
       (SELECT "documentId" FROM rrd_additional_objects WHERE "objectId"=${id}::int)) AND "archivedAt" IS NULL`;
  let items:Prisma.Sql;
  switch(section){
    case 'contracts':
      items=sql`SELECT c.id,c.number AS name,c.title AS detail,count(d.id)::int AS count,false pinned,false hidden
      FROM lab_review_contract_objects co JOIN lab_review_contracts c ON c.id=co."contractId"
      LEFT JOIN docs d ON d."contractId"=c.id AND d."objectId"=co."objectId" WHERE co."objectId"=${id}::int GROUP BY c.id`;break;
    case 'reviewers':
      items=sql`SELECT u.id,coalesce(nullif(u."fullName",''),u.login,u.id::text) AS name,NULL::text detail,
        count(*)::int AS count,false pinned,false hidden
        FROM docs d JOIN lab_reviewed_document_reviewers r ON r."documentId"=d.id
        JOIN app_users u ON u.id=r."userId" GROUP BY u.id
        UNION ALL SELECT -h.id,h.name,'Без учётной записи'::text,count(*)::int,false,false
        FROM docs d JOIN rrd_historical_reviewers h ON h.id=d."pendingReviewerId" GROUP BY h.id`;break;
    case 'layers':
      items=sql`SELECT min(d.id) id,coalesce(l.name,d."constructionLayerText",'Не указан') AS name,NULL::text detail,
        count(*)::int AS count,false pinned,false hidden
        FROM docs d LEFT JOIN lab_review_construction_layers l ON l.id=d."constructionLayerId"
        GROUP BY l.id,d."constructionLayerText"`;break;
    case 'components':
      items=sql`SELECT min(l.id) id,coalesce(m.name,'Без материала') AS name,
        concat_ws(' · ',coalesce(o.name,'Производитель не указан'),s.name) AS detail,
        count(DISTINCT d.id)::int AS count,false pinned,false hidden
        FROM docs d JOIN lab_reviewed_document_materials l ON l."documentId"=d.id
        LEFT JOIN materials m ON m.id=l."materialId"
        LEFT JOIN lab_review_counterparties o ON o.id=l."manufacturerId"
        LEFT JOIN lab_review_counterparties s ON s.id=d."supplierId"
        GROUP BY m.id,o.id,s.id`;break;
    case 'documents':{
      let filter=Prisma.empty;
      if(focus){
        const key=focus.id;
        switch(focus.kind){
          case 'suppliers':filter=sql`WHERE d."supplierId"=${key}::int`;break;
          case 'contractors':filter=sql`WHERE d."contractorId"=${key}::int`;break;
          case 'contracts':filter=sql`WHERE d."contractId"=${key}::int AND d."objectId"=${id}::int`;break;
          case 'reviewers':filter=key<0?sql`WHERE d."pendingReviewerId"=${-key}::int`:sql`WHERE EXISTS(SELECT FROM lab_reviewed_document_reviewers r
            WHERE r."documentId"=d.id AND r."userId"=${key}::int)`;break;
          case 'manufacturers':filter=sql`WHERE EXISTS(SELECT FROM lab_reviewed_document_materials l
            WHERE l."documentId"=d.id AND l."manufacturerId"=${key}::int)`;break;
          case 'layers':filter=sql`WHERE EXISTS(SELECT FROM docs h WHERE h.id=${key}::int AND
            (d."constructionLayerId",d."constructionLayerText") IS NOT DISTINCT FROM
            (h."constructionLayerId",h."constructionLayerText"))`;break;
          case 'components':filter=sql`WHERE EXISTS(SELECT FROM lab_reviewed_document_materials l
            JOIN lab_reviewed_document_materials ref ON ref.id=${key}::int JOIN docs h ON h.id=ref."documentId"
            WHERE l."documentId"=d.id AND (l."materialId",l."manufacturerId",d."supplierId") IS NOT DISTINCT FROM
            (ref."materialId",ref."manufacturerId",h."supplierId"))`;break;
        }
      }
      items=sql`SELECT d.id,concat_ws(' · ',d."sequenceNumber"::text||' '||t.code,d."mixtureDescription",d."compositionNumber") AS name,
        concat_ws(' · ',to_char(d."incomingDate",'DD.MM.YYYY'),d."incomingNumber",
          CASE WHEN d.status='RECOMMENDED' THEN 'Рекомендовано' ELSE 'Не рекомендовано' END) AS detail,
        1 AS count,false pinned,false hidden,d."incomingDate" AS dt
        FROM docs d JOIN lab_review_document_types t ON t.id=d."documentTypeId" ${filter}`;break;
    }
    default:{
      const col=section==='suppliers'?sql`d."supplierId"`:section==='contractors'?sql`d."contractorId"`:sql`l."manufacturerId"`;
      items=sql`SELECT o.id,o.name,CASE WHEN NOT o."isActive" THEN 'В архиве' END AS detail,coalesce(h.n,0) AS count,
        coalesce(NOT p.hidden,false) pinned,coalesce(p.hidden,false) hidden
        FROM (SELECT ${col} AS org,count(DISTINCT d.id)::int AS n FROM docs d
        ${section==='manufacturers'?sql`JOIN lab_reviewed_document_materials l ON l."documentId"=d.id`:Prisma.empty}
        GROUP BY ${col}) h
        FULL JOIN (SELECT "organizationId",hidden FROM rrd_object_preferences
          WHERE "objectId"=${id}::int AND role=${section}) p ON p."organizationId"=h.org
        JOIN lab_review_counterparties o ON o.id=coalesce(h.org,p."organizationId")`;
    }
  }
  const order=section==='documents'?sql`dt DESC,id DESC`:sql`hidden,pinned DESC,count DESC,name,id`;
  const rows=await db.$queryRaw<Line[]>(sql`WITH docs AS (${scope}),items AS (${items})
    SELECT id,name,detail,count,pinned,hidden FROM items
    WHERE strpos(lower(concat_ws(' ',name,detail)),lower(${search}))>0
    ORDER BY ${order} LIMIT 26 OFFSET ${(page-1)*25}`);
  return {object,rows:rows.slice(0,25).map(r=>section==='reviewers'?{...r,name:shortName(r.name)}:r),hasNext:rows.length>25};
}
