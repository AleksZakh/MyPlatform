import { defineEventHandler,getRouterParam,createError } from 'h3';
import { prisma } from '../../utils/prisma';
import { newsActor,newsCard,newsCardSelect } from '../../services/space-news';
import { positiveNewsId,visibleNewsWhere,type NewsDetail } from '../../../shared/utils/space-news';
export default defineEventHandler(async event=>{
  const {user}=await newsActor(event),id=positiveNewsId(getRouterParam(event,'id'));
  if(!id) throw createError({statusCode:404});
  const row=await prisma.spaceNewsPost.findFirst({where:{id,...visibleNewsWhere(user,new Date())},select:{...newsCardSelect(user.id),body:true}});
  if(!row) throw createError({statusCode:404,message:'Публикация недоступна.'});
  return {...newsCard(row),body:row.body} satisfies NewsDetail;
});
