import {defineEventHandler,setHeader,getHeader,readBody,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermanentAdmin} from '~~/server/services/lab/reviewed-documents/temporary-access';
import {reviewWrite} from '~~/server/services/lab/reviewed-documents/edit';
import {linkInput,linkHistorical} from '~~/server/services/lab/reviewed-documents/historical-reviewers';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');
  if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403});
  const actor=await requirePermanentAdmin(event);
  if(event.context.usageActor?.id!==actor)throw createError({statusCode:401});
  const input=linkInput(await readBody(event));
  return reviewWrite(prisma,tx=>linkHistorical(event,tx,actor,input));
});
