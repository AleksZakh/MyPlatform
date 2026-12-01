import {prisma} from '../../utils/prisma';
import {uptsActor} from '../../services/upts-access';
import {projectWhere} from '../../services/work/policy';
export default defineEventHandler(async event=>{
 const a=await uptsActor(event);
 const rows=await prisma.uptsNotification.findMany({where:{recipientId:a.id,readAt:null,task:{OR:[{assigneeId:a.id},{status:'REVIEW',uptsWorkMeta:{path:['completionPolicy','reviewerId'],equals:a.id}}],deletedAt:null,project:{...projectWhere(a),archivedAt:null},uptsContract:{deletedAt:null}}},select:{id:true,taskId:true,task:{select:{uptsContractId:true}}},orderBy:{createdAt:'desc'}});
 return rows.map(n=>({id:n.id,taskId:n.taskId,contractId:n.task.uptsContractId}));
});
