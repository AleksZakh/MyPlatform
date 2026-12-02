import { defineEventHandler,getRouterParam,createError } from 'h3';
import { prisma } from '../../../utils/prisma';
import { newsActor,requireNewsWrite } from '../../../services/space-news';
import { positiveNewsId,visibleNewsWhere } from '../../../../shared/utils/space-news';
export default defineEventHandler(async event=>{
  const {user}=await newsActor(event); requireNewsWrite(event);
  const id=positiveNewsId(getRouterParam(event,'id'));
  if(!id) throw createError({statusCode:404});
  return prisma.$transaction(async tx=>{
    const post=await tx.spaceNewsPost.findFirst({where:{id,...visibleNewsWhere(user,new Date())},select:{id:true}});
    if(!post) throw createError({statusCode:404,message:'Публикация недоступна.'});
    // createMany/skipDuplicates handles concurrent clicks and preserves the first read time.
    await tx.spaceNewsRead.createMany({data:[{postId:id,userId:user.id}],skipDuplicates:true});
    return {ok:true};
  });
});
