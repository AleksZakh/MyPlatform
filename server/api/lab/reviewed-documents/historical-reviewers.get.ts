import {defineEventHandler,setHeader,getQuery,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermanentAdmin} from '~~/server/services/lab/reviewed-documents/temporary-access';
import {readReview} from '~~/server/services/lab/reviewed-documents/records';
import {historyOptions} from '~~/server/services/lab/reviewed-documents/historical-reviewers';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');
  if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  await requirePermanentAdmin(event);
  return readReview(event,prisma,()=>historyOptions(prisma,getQuery(event).q??''),'Проверяющие из реестра 2025 года','rrd.history.open');
});
