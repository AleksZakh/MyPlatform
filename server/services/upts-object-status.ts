import type {Prisma} from '@prisma/client';
import {objectStatus,objectProgress,emptyWorkCounts,type WorkCounts} from '../../shared/utils/upts-object-status';
export async function objectSummaries(db:Prisma.TransactionClient,ids:number[]){
 if(!ids.length)return new Map<number,{status:ReturnType<typeof objectStatus>;progress:ReturnType<typeof objectProgress>}>();
 const [live,blocked,history]=await Promise.all([
  db.workTask.groupBy({by:['uptsContractId','status'],where:{uptsContractId:{in:ids},deletedAt:null},_count:{_all:true}}),
  db.workTask.groupBy({by:['uptsContractId'],where:{uptsContractId:{in:ids},deletedAt:null,status:{notIn:['DONE','CANCELLED']},blockedReason:{not:''}},_count:{_all:true}}),
  db.uptsHistoricalWork.groupBy({by:['contractId','historicalState'],where:{contractId:{in:ids}},_count:{_all:true}})
 ]);
 const counts=new Map(ids.map(id=>[id,emptyWorkCounts()]));
 const keys:Record<string,keyof WorkCounts>={TODO:'todo',IN_PROGRESS:'active',REVIEW:'review',DONE:'done',CANCELLED:'cancelled'};
 for(const t of live){const c=t.uptsContractId?counts.get(t.uptsContractId):undefined;if(c)c[keys[t.status]||'review']+=t._count._all;}
 for(const t of blocked){const c=t.uptsContractId?counts.get(t.uptsContractId):undefined;if(c)c.blocked+=t._count._all;}
 for(const h of history){const c=counts.get(h.contractId);if(!c)continue;const n=h._count._all;if(h.historicalState==='COMPLETION_REPORTED')c.done+=n;else{c.review+=n;if(h.historicalState==='REVIEW_REQUIRED')c.blocked+=n;}}
 return new Map([...counts].map(([id,c])=>[id,{status:objectStatus(c),progress:objectProgress(c)}]));
}

export async function objectStatuses(db:Prisma.TransactionClient,ids:number[]){return new Map([...(await objectSummaries(db,ids))].map(([id,s])=>[id,s.status]));}
