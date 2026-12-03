import { defineEventHandler,getQuery } from 'h3';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../utils/prisma';
import { newsAdmin,adminNews,adminNewsSelect } from '../../services/space-news';
import { newsPage,type AdminNewsList } from '../../../shared/utils/space-news';
export default defineEventHandler(async event=>{
  await newsAdmin(event);
  const q=getQuery(event), search=typeof q.search==='string'?q.search.trim().slice(0,180):'';
  const where:Prisma.SpaceNewsPostWhereInput=search?{OR:[{title:{contains:search,mode:'insensitive'}},{summary:{contains:search,mode:'insensitive'}}]}:{};
  const pageSize=20;
  const [total,departments,groups]=await Promise.all([prisma.spaceNewsPost.count({where}),prisma.department.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:'asc'}}),prisma.spaceGroup.findMany({select:{id:true,name:true,isActive:true},orderBy:[{name:'asc'},{id:'asc'}]})]);
  const page=Math.min(newsPage(q.page),Math.max(1,Math.ceil(total/pageSize)));
  const items=await prisma.spaceNewsPost.findMany({where,select:adminNewsSelect,orderBy:[{updatedAt:'desc'},{id:'desc'}],skip:(page-1)*pageSize,take:pageSize});
  return {items:items.map(adminNews),total,page,pageSize,departments,groups} satisfies AdminNewsList;
});
