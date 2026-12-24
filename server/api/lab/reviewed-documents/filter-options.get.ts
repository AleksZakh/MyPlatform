import {defineEventHandler,getQuery,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE} from '~~/shared/lab-reviewed-documents/catalog';
import {registryChoiceFields,type RegistryChoiceField} from '~~/shared/lab-reviewed-documents/registry';
import {readReview,reviewerOptions} from '~~/server/services/lab/reviewed-documents/records';
import {registryFilterOptions} from '~~/server/services/lab/reviewed-documents/filter-options';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  await requirePermission(event,RESOURCE,'VIEW');
  const q=getQuery(event),field=q.field as RegistryChoiceField,search=q.search??'',rawPage=q.page??'1',source=q.source??'reference';
  if(!registryChoiceFields.includes(field)||typeof search!=='string'||search.length>200||search.includes('\0')||typeof rawPage!=='string'||!/^\d{1,6}$/.test(rawPage)||Number(rawPage)<1||Number(rawPage)>100000||(source!=='reference'&&source!=='text')||(source==='text'&&field!=='basis'&&field!=='layer'&&field!=='reviewers'))throw createError({statusCode:400,message:'Некорректный параметр списка.'});
  let full=false;try{await requirePermission(event,RESOURCE,'CREATE',{auditDenial:false});full=true;}catch(e:unknown){if((e as {statusCode?:number})?.statusCode!==403)throw e;}
  if(!full&&(field==='materials'||field==='manufacturers'))throw createError({statusCode:403,message:'Фильтр недоступен.'});
  let scope:import('@prisma/client').Prisma.LabReviewedDocumentWhereInput|undefined;
  if(q.scope!==undefined){
    if(typeof q.scope!=='string'||q.scope.length>12000)throw createError({statusCode:400});
    let params;
    try{params=JSON.parse(q.scope)}catch{throw createError({statusCode:400})}
    if(!params||typeof params!=='object'||Array.isArray(params))throw createError({statusCode:400});
    const {registryQuery}=await import('~~/server/services/lab/reviewed-documents/registry');
    scope=registryQuery(params,full).where;
  }
  return readReview(event,prisma,async()=>{
    let reviewerIds:number[]=[],warning='';
    if(!scope&&full&&field==='reviewers'&&source==='reference'){try{reviewerIds=(await reviewerOptions(prisma)).map(x=>x.id);}catch(e:unknown){if((e as {statusCode?:number})?.statusCode!==503)throw e;warning='Кэш AD недоступен: показаны проверяющие из сохранённых записей.';}}
    const result=await registryFilterOptions(prisma,field,search.trim(),Number(rawPage),full,source,reviewerIds,scope);
    if(field==='materials'&&result.rows.length){
      const {materialGroups}=await import('~~/server/services/lab/reviewed-documents/material-groups');
      const groups=await materialGroups(prisma,result.rows.map(r=>Number(r.value.slice(3))));
      return {...result,warning,rows:result.rows.map(r=>({...r,group:groups.get(Number(r.value.slice(3)))||'Вид не указан'}))};
    }
    return {...result,warning};
  },`Подбор значения фильтра РРД: ${field}`,'rrd.record.filter.options');
});
