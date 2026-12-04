import {Prisma} from '@prisma/client';
import {getQuery,type H3Event} from 'h3';
import {prisma} from '../utils/prisma';
import {uptsActor} from './upts-access';
import {projectWhere} from './work/policy';
import {contractConditions} from './upts-registry';
import {pageWindow} from '../../shared/utils/upts-pagination';
import {positiveId} from './work/input';
import {fail} from './work/service';

type Filters={contractId:number|null;employeeId:number|null;text:string;documentType:string;status:string};
export async function assetPage(ids:number[],filters:Filters,requested:number,size:number){
 if(!ids.length)return {links:[],page:pageWindow(0,1,size)};
 const term='%'+filters.text.replace(/[\\%_]/g,'\\$&')+'%';
 const withoutText=contractConditions(ids,{...filters,text:''});
 const withText=contractConditions(ids,filters);
 const linked=(where:Prisma.Sql)=>Prisma.sql`EXISTS(SELECT 1 FROM upts_case_objects co JOIN upts_contracts c ON c.id=co."contractId" JOIN work_projects p ON p.id=c."projectId" WHERE co."objectId"=po."objectId" AND c."projectId"=po."projectId" AND ${where})`;
 const conditions:Prisma.Sql[]=[Prisma.sql`po."projectId" IN (${Prisma.join(ids)})`];
 if(filters.contractId||filters.employeeId||filters.documentType||filters.status)conditions.push(linked(withoutText));
 if(filters.text)conditions.push(Prisma.sql`(o.name ILIKE ${term} OR o."cadastralNumber" ILIKE ${term} OR o.address ILIKE ${term} OR ${linked(withText)})`);
 const where=Prisma.join(conditions,' AND ');
 const [count]=await prisma.$queryRaw<{total:number}[]>`SELECT count(*)::int total FROM upts_project_objects po JOIN upts_objects o ON o.id=po."objectId" WHERE ${where}`;
 const page=pageWindow(count?.total||0,requested,size);
 const rows=await prisma.$queryRaw<{id:number}[]>`SELECT po.id FROM upts_project_objects po JOIN upts_objects o ON o.id=po."objectId" WHERE ${where} ORDER BY po.id LIMIT ${size} OFFSET ${page.start}`;
 if(!rows.length)return {links:[],page};
 const links=await prisma.uptsProjectObject.findMany({where:{id:{in:rows.map(r=>r.id)},projectId:{in:ids}},include:{object:true},orderBy:{id:'asc'}});
 if(!links.length)return {links:[],page};
 const counts=await prisma.$queryRaw<{id:number;count:number}[]>`SELECT po.id,count(DISTINCT c.id)::int count FROM upts_project_objects po LEFT JOIN upts_case_objects co ON co."objectId"=po."objectId" LEFT JOIN upts_contracts c ON c.id=co."contractId" AND c."projectId"=po."projectId" AND c."deletedAt" IS NULL WHERE po.id IN (${Prisma.join(links.map(l=>l.id))}) GROUP BY po.id`;
 const byId=new Map(counts.map(r=>[r.id,r.count]));
 return {page,links:links.map(l=>({...l,caseCount:byId.get(l.id)||0}))};
}
export async function assetCases(event:H3Event,linkId:number){
 const a=await uptsActor(event),q=getQuery(event);
 const link=await prisma.uptsProjectObject.findFirst({where:{id:linkId,project:{isDemo:false,project:projectWhere(a)}},include:{object:true}});
 if(!link)fail(404,'Участок или сооружение недоступно.');
 const size=[15,24,48,96].includes(Number(q.pageSize))?Number(q.pageSize):15,requested=q.page?positiveId(q.page):1;
 const where={projectId:link.projectId,deletedAt:null,caseObjects:{some:{objectId:link.objectId}}};
 const page=pageWindow(await prisma.uptsContract.count({where}),requested,size);
 const items=await prisma.uptsContract.findMany({where,select:{id:true,number:true,name:true,caseObjects:{where:{objectId:link.objectId},select:{role:true}}},orderBy:{id:'desc'},skip:page.start,take:size});
 return {object:link.object,projectId:link.projectId,items:items.map(c=>({id:c.id,number:c.number,name:c.name,roles:[...new Set(c.caseObjects.map(x=>x.role))]})),total:page.total,page:page.page,pageSize:size};
}
