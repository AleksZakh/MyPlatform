import type {UptsWorkMeta} from '../../../../shared/types/upts-object';
import {z} from 'zod';
import {prisma} from '../../../utils/prisma';
import {uptsActor} from '../../../services/upts-access';
import {getTask} from '../../../services/work/service';
import {parse} from '../../../services/work/input';
import {workBody} from '../../../services/work/access';
import {writeAuditEvent} from '../../../utils/auditLog';
const schema=z.object({taskId:z.number().int().positive(),ids:z.array(z.string().uuid()).min(1).max(500)}).strict();
export default defineEventHandler(async event=>{
 const a=await uptsActor(event),v=parse(schema,await workBody(event));
 const t=await getTask(event,v.taskId);if(!t.uptsContractId||(t.assigneeId!==a.id && !(t.status==='REVIEW'&&(t.uptsWorkMeta as UptsWorkMeta|null)?.completionPolicy?.reviewerId===a.id)))throw createError({statusCode:403});
 return prisma.$transaction(async tx=>{
 const result=await tx.uptsNotification.updateMany({where:{id:{in:v.ids},recipientId:a.id,taskId:t.id,readAt:null,task:{OR:[{assigneeId:a.id},{status:'REVIEW',uptsWorkMeta:{path:['completionPolicy','reviewerId'],equals:a.id}}],deletedAt:null}},data:{readAt:new Date()}});
 if(result.count)await writeAuditEvent({event,db:tx,actorUserId:a.id,category:'DATA',result:'SUCCESS',resourceKey:'upts.objects',entityType:'WorkTask',entityId:t.id,action:'READ',note:'УПТС: исполнитель открыл назначенную работу'});
 return {ok:true};
 });
});
