import {defineEventHandler,getQuery,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE} from '~~/shared/lab-reviewed-documents/catalog';
import {objectCard,sections,type Section} from '~~/server/services/lab/reviewed-documents/object-card';
import {readReview} from '~~/server/services/lab/reviewed-documents/records';
import {recordId} from '~~/server/services/lab/reviewed-documents/registry';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');
  if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  await requirePermission(event,RESOURCE,'VIEW');
  // Same access as the full registry. Partial readers cannot enumerate ingredients.
  await requirePermission(event,RESOURCE,'CREATE');
  const q=getQuery(event),id=recordId(q.id),page=recordId(q.page??'1'),tab=q.tab as Section;
  const search=q.search??'';
  if(!sections.includes(tab)||page>100000||typeof search!=='string'||search.length>500||search.includes('\0'))throw createError({statusCode:400});
  const focus=q.group?{kind:q.group as Section,id:q.group==='reviewers'&&typeof q.groupId==='string'&&q.groupId.startsWith('-')?-recordId(q.groupId.slice(1)):recordId(q.groupId)}:undefined;
  if(focus&&(tab!=='documents'||focus.kind==='documents'||!sections.includes(focus.kind)))throw createError({statusCode:400});
  return readReview(event,prisma,()=>objectCard(prisma,id,tab,page,search.trim(),focus),`Карточка объекта РРД № ${id}, раздел ${tab}`,'rrd.object.open');
});
