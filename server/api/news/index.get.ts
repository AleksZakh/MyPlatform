import { defineEventHandler,getQuery,createError } from 'h3';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../utils/prisma';
import { newsActor,newsCard,newsCardSelect } from '../../services/space-news';
import { newsVisibility } from '../../services/space-news-visibility';
import { isNewsCategory,newsPage,type NewsList } from '../../../shared/utils/space-news';
export default defineEventHandler(async event => {
  const {user}=await newsActor(event);
  const q=getQuery(event),category=q.category;
  if(category!==undefined&&category!=='ALL'&&!isNewsCategory(category)) throw createError({statusCode:400,message:'Неизвестная категория.'});
  const base:Prisma.SpaceNewsPostWhereInput=await newsVisibility(event,user,new Date());
  const where:Prisma.SpaceNewsPostWhereInput={AND:[base, ...(isNewsCategory(category)?[{category}]:[]), ...(q.unread==='1'?[{reads:{none:{userId:user.id}}}]:[])]};
  const pageSize=q.full==='1'?20:5;
  return prisma.$transaction(async tx=>{
    const [total,unread]=await Promise.all([tx.spaceNewsPost.count({where}),tx.spaceNewsPost.count({where:{AND:[base,{reads:{none:{userId:user.id}}}]}})]);
    const page=Math.min(newsPage(q.page),Math.max(1,Math.ceil(total/pageSize)));
    const rows=await tx.spaceNewsPost.findMany({where,select:newsCardSelect(user.id),orderBy:[{isPinned:'desc'},{publishAt:'desc'},{id:'desc'}],skip:(page-1)*pageSize,take:pageSize});
    return {items:rows.map(newsCard),total,unread,page,pageSize} satisfies NewsList;
  });
});
