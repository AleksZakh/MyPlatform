import {createError} from 'h3'
import type {Prisma} from '@prisma/client'
import {isDirectory,maxEntries,type Directory,type Entry,type Selection} from '~~/shared/lab-duplicates'
export type DB=Prisma.TransactionClient
export function fail(message:string,statusCode=409):never {
  throw createError({statusCode,message,data:{message}})
}
export function validSelection(s:unknown):Selection{
  if(!s||typeof s!=='object')return fail('Проверьте выбор.',400)
  const {kind,ids,target,anchor,decisions=[]}=s as Selection
  if(!isDirectory(kind)||!Array.isArray(ids)||ids.length<2||ids.length>maxEntries||new Set(ids).size!==ids.length||
    !ids.includes(anchor)||!ids.includes(target)||ids.some(n=>!Number.isSafeInteger(n)||n===0||Math.abs(n)>2147483647||(n<0&&kind!=='organizations')))
    return fail('Выберите исходную запись, дубли и одну итоговую карточку.',400)
  if(!Array.isArray(decisions)||decisions.length>1000||kind!=='objects'&&decisions.length||
     decisions.some(d=>!d||!Number.isSafeInteger(d.id)||!Number.isSafeInteger(d.keep)||typeof d.name!=='string'||
      d.name.length>2000||/[\u0000-\u001f]/u.test(d.name))||new Set(decisions.map(d=>d.id)).size!==decisions.length)
    fail('Проверьте решения по местам отбора.',400)
  return {kind,anchor,decisions:decisions.map(d=>({id:d.id,keep:d.keep,name:d.name.trim()})).sort((a,b)=>a.id-b.id),ids:[...ids].sort((a,b)=>a-b),target}
}
export async function directory(db:DB,kind:Directory,ids?:number[]):Promise<Entry[]>{
  const where=ids?{id:{in:ids}}:{}
  const orderBy={id:'asc' as const}
  const old=(r:{id:number;name:string;note:string|null;deletedAt:Date|null}):Entry=>
    ({id:r.id,name:r.name,active:r.deletedAt===null,note:r.note||''})
  const base={id:true,name:true,note:true,deletedAt:true}
  switch(kind){
    case 'objects':return (await db.testObject.findMany({where,orderBy,select:{...base,fullName:true}}))
      .map(r=>({...old(r),detail:r.fullName||''}))
    case 'locations':return (await db.testLocation.findMany({where,orderBy,select:{...base,testObject:{select:{name:true,id:true}}}}))
      .map(r=>({...old(r),detail:'№ '+r.testObject.id+' · '+r.testObject.name}))
    case 'inspectors':return (await db.inspector.findMany({where,orderBy,select:base})).map(old)
    case 'types':return (await db.labReviewDocumentType.findMany({where,orderBy})).map(r=>({id:r.id,name:r.name,detail:r.code,active:r.isActive}))
    case 'plps':return (await db.plp.findMany({where,orderBy,select:base})).map(old)
    case 'materials':return (await db.material.findMany({where,orderBy,select:base})).map(old)
    case 'layers':return (await db.labReviewConstructionLayer.findMany({where,orderBy})).map(r=>({id:r.id,name:r.name,active:r.isActive}))
    case 'contracts':return (await db.labReviewContract.findMany({where,orderBy})).map(r=>({id:r.id,name:r.number,detail:r.title||'',active:r.isActive}))
    case 'organizations':{
      const parties=await db.labReviewCounterparty.findMany({where,orderBy,include:{
        aliases:{orderBy:{alias:'asc'}},manufacturer:{select:{name:true}},
        secondarySources:{orderBy:{manufacturerId:'asc'},include:{manufacturer:{select:{name:true}}}}
      }})
      // Negative keys are display-only references to unassigned manufacturers. Never confuse the two ID spaces.
      const free=await db.manufacturer.findMany({where:{...(ids?{id:{in:ids.filter(i=>i<0).map(i=>-i)}}:{}),
        reviewedDocumentCounterparty:null,secondaryRrdSource:null},orderBy,select:base})
      return [...parties.map(r=>({id:r.id,name:r.name,active:r.isActive,
        detail:[r.isContractor&&'Подрядчик',r.isSupplier&&'Поставщик',r.isManufacturer&&'Производитель'].filter(Boolean).join(' · '),
        aliases:[...new Set([...r.aliases.map(a=>a.alias),r.manufacturer?.name||'',...r.secondarySources.map(x=>x.manufacturer.name)])].filter(s=>s&&s!==r.name)
      })),...free.map(r=>({...old(r),id:-r.id,detail:'Производитель из РВК'}))]
    }
  }
}
