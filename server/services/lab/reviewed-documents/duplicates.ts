import type {PrismaClient} from '@prisma/client';
import type {ReviewCreateInput} from '~~/shared/lab-reviewed-documents/create';
import {normalizeReviewDate} from '~~/shared/lab-reviewed-documents/date';
import {reviewCurrentYear} from '~~/shared/lab-reviewed-documents/create';
export async function duplicateCandidates(db:PrismaClient,input:ReviewCreateInput){
  const date=normalizeReviewDate(input.incomingDate,reviewCurrentYear());
  if(!date)throw Error('Некорректная дата.');
  const ids=input.additionalObjectId?[input.objectId,input.additionalObjectId]:[input.objectId];
  const sharedObject={OR:[{objectId:{in:ids}},{additionalObjects:{some:{objectId:{in:ids}}}}]};
  const rows=await db.labReviewedDocument.findMany({where:{archivedAt:null,AND:[sharedObject],documentTypeId:input.documentTypeId,OR:[{incomingDate:new Date(`${date.iso}T00:00:00.000Z`),incomingNumber:{equals:input.incomingNumber,mode:'insensitive'}},...(input.compositionNumber?[{compositionNumber:{equals:input.compositionNumber,mode:'insensitive' as const}}]:[])]},select:{id:true,sequenceNumber:true,incomingDate:true,incomingNumber:true,compositionNumber:true,status:true,documentType:{select:{code:true}}},orderBy:{id:'desc'},take:6});
  return {rows:rows.slice(0,5).map(r=>({id:r.id,sequenceNumber:r.sequenceNumber,code:r.documentType.code,incomingDate:r.incomingDate.toISOString().slice(0,10).split('-').reverse().join('.'),incomingNumber:r.incomingNumber,compositionNumber:r.compositionNumber,status:r.status})),hasMore:rows.length>5};
}
