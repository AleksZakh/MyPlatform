import {createHash} from 'node:crypto'
import {open} from 'node:fs/promises'
import {constants} from 'node:fs'
import {join} from 'node:path'
import {createError,defineEventHandler,setHeader} from 'h3'
import {prisma} from '../../utils/prisma'
import {requirePermission} from '../../services/access-control.service'
import {rootInfo} from '../../services/ointo/file-storage.mjs'
import {schedulesForDay} from '../../services/ointo/schedules'
import {moscowDay} from '../../../shared/ointo-metrology'
import type {ReviewRow,ReviewSource} from '../../../shared/ointo-review'

const expected='dc50a06b79eb6370d6af19a39e97db3c849246c76902438cad1fbd1258897625'
async function snapshot():Promise<(ReviewSource & {legacy:string})[]>{
  try{
    const root=await rootInfo()
    if(!root)throw Error()
    const f=await open(join(root,'metrology-review-v1.json'),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
    try{
      const st=await f.stat()
      if(!st.isFile()||st.size>256000||(st.mode&0o027)!==0)throw Error()
      const bytes=await f.readFile()
      if(createHash('sha256').update(bytes).digest('hex')!==expected)throw Error()
      return JSON.parse(bytes.toString('utf8'))
    }finally{await f.close()}
  }catch{throw createError({statusCode:503,message:'Проверьте файл сверки в закрытом хранилище ОИТО.'})}
}
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)throw createError({statusCode:401})
  const actor=await requirePermission(event,'ointo.section','VIEW')
  if(!actor.isSystemAdmin)throw createError({statusCode:403})
  await requirePermission(event,'ointo.registry','VIEW')
  const source=await snapshot()
  const assets=await prisma.ointoAsset.findMany({
    where:{legacyId:{in:source.map(r=>r.legacy)}},
    select:{id:true,legacyId:true,equipmentCode:true,catalogItem:{select:{name:true}},accountingAsset:{select:{inventoryNumber:true}}}
  })
  const byLegacy=new Map(assets.map(a=>[a.legacyId,a]))
  const byId=new Map<number,ReviewRow['schedules']>()
  const allowed=new Set(assets.map(a=>a.id))
  for(const {assetId,id,type,due,suspended} of await schedulesForDay(moscowDay())){
    if(!allowed.has(assetId))continue
    const list=byId.get(assetId)||[]
    list.push({id,type,due,suspended})
    byId.set(assetId,list)
  }
  return source.map(({legacy,...r}):ReviewRow=>{
    const a=byLegacy.get(legacy)
    if(!a||a.equipmentCode!==r.code)return {...r,assetId:null,name:'Нет точного совпадения',inventory:'',schedules:[]}
    return {...r,assetId:a.id,name:a.catalogItem.name,inventory:a.accountingAsset?.inventoryNumber||'',schedules:byId.get(a.id)||[]}
  })
})
