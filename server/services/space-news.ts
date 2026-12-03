import { createError, getHeader, setHeader, type H3Event } from 'h3';
import type { Prisma } from '@prisma/client';
import { getAccessActor, requirePermission } from './access-control.service';
import type { AdminNews, NewsCard, NewsCategory, NewsStatus, NewsAudience } from '../../shared/utils/space-news';
export async function newsActor(event:H3Event) {
  setHeader(event,'Cache-Control','private, no-store');
  if (event.context.externalSessionRevoked) throw createError({statusCode:401});
  return getAccessActor(event);
}
export async function newsAdmin(event:H3Event) {
  const actor=await newsActor(event);
  if(!actor.isSystemAdmin) throw createError({statusCode:403,message:'Управление новостями доступно системному администратору.'});
  await requirePermission(event,'admin.center','VIEW');
  return actor;
}
export function requireNewsWrite(event:H3Event) {
  if(getHeader(event,'x-space-news')!=='1') throw createError({statusCode:403,message:'Недопустимый запрос.'});
}
export const newsCardSelect = (userId:number) => ({
  id:true,title:true,summary:true,category:true,publishAt:true,isPinned:true,
  reads:{where:{userId},select:{userId:true},take:1},
} satisfies Prisma.SpaceNewsPostSelect);
export function newsCard(row:{id:number;title:string;summary:string;category:string;publishAt:Date|null;isPinned:boolean;reads:unknown[]}):NewsCard {
  if(!row.publishAt) throw createError({statusCode:500,message:'Некорректная публикация.'});
  return {id:row.id,title:row.title,summary:row.summary,category:row.category as NewsCategory,publishAt:row.publishAt.toISOString(),isPinned:row.isPinned,isRead:row.reads.length>0};
}
export const adminNewsSelect={id:true,title:true,summary:true,body:true,category:true,status:true,audience:true,departmentId:true,isPinned:true,publishAt:true,revision:true,updatedAt:true,department:{select:{name:true}},groupTargets:{orderBy:{groupId:'asc'},select:{groupId:true,group:{select:{id:true,name:true,isActive:true}}}}} satisfies Prisma.SpaceNewsPostSelect;
export function adminNews(row:Prisma.SpaceNewsPostGetPayload<{select:typeof adminNewsSelect}>):AdminNews {
  return {id:row.id,title:row.title,summary:row.summary,body:row.body,category:row.category as NewsCategory,status:row.status as NewsStatus,audience:row.audience as NewsAudience,departmentId:row.departmentId,departmentName:row.department?.name??null,groupIds:row.groupTargets.map(target=>target.groupId),groups:row.groupTargets.map(target=>target.group),isPinned:row.isPinned,publishAt:row.publishAt?.toISOString()??null,revision:row.revision,updatedAt:row.updatedAt.toISOString()};
}
