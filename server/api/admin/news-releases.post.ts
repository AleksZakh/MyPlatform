import { defineEventHandler, readBody, createError } from 'h3';
import { prisma } from '../../utils/prisma';
import { newsAdmin, requireNewsWrite } from '../../services/space-news';
import { RELEASE_NEWS, releaseNewsInput } from '../../../shared/utils/space-release-news';
import { parseNewsInput } from '../../../shared/utils/space-news';
export default defineEventHandler(async event => {
  const actor = await newsAdmin(event);
  requireNewsWrite(event);
  const request = await readBody(event);
  if (!request || typeof request !== 'object' || Array.isArray(request) || Object.keys(request).length !== 1 || request.confirm !== true)
    throw createError({statusCode:400,message:'Подтвердите публикацию обзора обновлений.'});
  // Validate the complete bundle before writing. A unique database key also protects concurrent/repeated calls.
  const posts = RELEASE_NEWS.map(item => {
    const input = parseNewsInput(releaseNewsInput(item));
    if (!input || !/^[a-z0-9-]{1,120}$/.test(item.key)) throw createError({statusCode:500,message:'Некорректный комплект новостей.'});
    return {item,input};
  });
  return prisma.$transaction(async tx => {
    const created: string[] = [], skipped: string[] = [];
    const now = new Date();
    for (const {item,input} of posts) {
      // Also preserve an existing manually created overview with exactly the same title/category.
      const existing = await tx.spaceNewsPost.findFirst({where:{OR:[{sourceKey:item.key},{title:item.title,category:'UPDATE'}]},select:{id:true}});
      if (existing) { skipped.push(item.title); continue; }
      const {groupIds,...fields}=input;
      if(groupIds.length) throw createError({statusCode:500,message:'Неверная аудитория обзора обновлений.'});
      const inserted = await tx.spaceNewsPost.createMany({data:[{...fields,sourceKey:item.key,publishAt:now,authorId:actor.user.id,editorId:actor.user.id}],skipDuplicates:true});
      if (!inserted.count) { skipped.push(item.title); continue; }
      const row = await tx.spaceNewsPost.findUniqueOrThrow({where:{sourceKey:item.key},select:{id:true,title:true,status:true,audience:true,isPinned:true,publishAt:true,revision:true}});
      await tx.auditLog.create({data:{entityType:'SpaceNewsPost',entityId:row.id,category:'SYSTEM',result:'SUCCESS',resourceKey:'admin.center',action:'CREATE',actorUserId:actor.user.id,actorLogin:actor.user.login,actorAuthType:actor.user.authType,actorEmail:actor.user.email||actor.user.login||`user:${actor.user.id}`,route:'/api/admin/news-releases',method:'POST',note:`Space News: ${row.title}`,afterData:{sourceKey:item.key,title:row.title,status:row.status,audience:row.audience,isPinned:row.isPinned,publishAt:row.publishAt?.toISOString()??null,revision:row.revision}}});
      created.push(item.title);
    }
    return {created,skipped};
  });
});
