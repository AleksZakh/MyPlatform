import { defineEventHandler,readBody,createError } from 'h3';
import { prisma } from '../../utils/prisma';
import { newsAdmin,requireNewsWrite,adminNews,adminNewsSelect } from '../../services/space-news';
import { parseNewsInput,positiveNewsId } from '../../../shared/utils/space-news';
export default defineEventHandler(async event=>{
  const actor=await newsAdmin(event); requireNewsWrite(event);
  const raw=await readBody(event);
  if(!raw||typeof raw!=='object'||Array.isArray(raw)) throw createError({statusCode:400,message:'Некорректная публикация.'});
  const {id:rawId,revision:rawRevision,...fields}=raw;
  const id=rawId===undefined?null:positiveNewsId(rawId), revision=positiveNewsId(rawRevision);
  if((rawId!==undefined&&(!id||!revision))||(rawId===undefined&&rawRevision!==undefined)) throw createError({statusCode:400,message:'Некорректная версия публикации.'});
  const input=parseNewsInput(fields);
  if(!input) throw createError({statusCode:400,message:'Проверьте заголовок, текст, аудиторию и дату публикации.'});
  const {publishAt,groupIds,...rest}=input;
  const data={...rest,publishAt:publishAt?new Date(publishAt):input.status==='PUBLISHED'?new Date():null,editorId:actor.user.id};
  return prisma.$transaction(async tx=>{
    if(input.departmentId!==null) {
      const department=await tx.department.findFirst({where:{id:input.departmentId,isActive:true},select:{id:true}});
      if(!department) throw createError({statusCode:400,message:'Подразделение отсутствует или отключено.'});
    }
    if(groupIds.length) {
      const count=await tx.spaceGroup.count({where:{id:{in:groupIds},...(input.status==='ARCHIVED'?{}:{isActive:true})}});
      if(count!==groupIds.length) throw createError({statusCode:400,message:'Одна или несколько групп Space отсутствуют или отключены. Обновите список и проверьте аудиторию.'});
    }
    let postId:number;
    if(id!==null) {
      const updated=await tx.spaceNewsPost.updateMany({where:{id,revision:revision!},data:{...data,revision:{increment:1}}});
      if(!updated.count) throw createError({statusCode:409,message:'Публикация изменена другим администратором. Обновите список.'});
      postId=id;
    } else {
      const created=await tx.spaceNewsPost.create({data:{...data,authorId:actor.user.id},select:{id:true}});
      postId=created.id;
    }
    // Changes of audience and the publication are committed atomically with audit.
    await tx.spaceNewsGroupTarget.deleteMany({where:{postId}});
    if(groupIds.length) await tx.spaceNewsGroupTarget.createMany({data:groupIds.map(groupId=>({postId,groupId}))});
    const row=await tx.spaceNewsPost.findUniqueOrThrow({where:{id:postId},select:adminNewsSelect});
    // Atomic with the publication: an audit failure rolls back the write.
    await tx.auditLog.create({data:{entityType:'SpaceNewsPost',entityId:row.id,category:'SYSTEM',result:'SUCCESS',resourceKey:'admin.center',action:id?'UPDATE':'CREATE',actorUserId:actor.user.id,actorLogin:actor.user.login,actorAuthType:actor.user.authType,actorEmail:actor.user.email||actor.user.login||`user:${actor.user.id}`,route:'/api/admin/news',method:'POST',note:`Space News: ${row.title}`,afterData:{title:row.title,status:row.status,audience:row.audience,departmentId:row.departmentId,groupIds:row.groupTargets.map(target=>target.groupId),isPinned:row.isPinned,publishAt:row.publishAt?.toISOString()??null,revision:row.revision}}});
    return adminNews(row);
  });
});
