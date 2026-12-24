import {createHash} from 'node:crypto'
import type {Prisma,PrismaClient} from '@prisma/client'
import type {Card,Snapshot} from '~~/shared/data-admin/types'
import {dictionaryKey} from '~~/shared/data-admin/words'
import {type DB,fail} from '../lab/duplicates/catalog'
import type {Actor} from '../lab/duplicates/service'
import {resolve} from './sources'

const hash=(data:unknown)=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
export const fingerprint=hash
const stamp=(a:Card,b:Card)=>hash([hash(a),hash(b)])
export async function snapshot(db:PrismaClient,key:unknown):Promise<Snapshot>{
  const src=resolve(key)
  return db.$transaction(async tx=>{
    const cards=await src.read(tx)
    const index=new Map(cards.map(r=>[r.id,r]))
    if(index.size!==cards.length)fail('Источник вернул неоднозначные идентификаторы.')
    const rules=await tx.dataMatchRule.findMany({where:{scope:{in:['*',src.key]}},orderBy:[{scope:'asc'},{term:'asc'}],
      select:{id:true,scope:true,term:true,expansion:true,revision:true}})
    const saved=await tx.dataMatchExclusion.findMany({where:{scope:src.key},orderBy:{changedAt:'desc'}})
    const exclusions=saved.map(({id,a,b,revision,changedAt,login,stamp:old})=>{
      const left=index.get(a),right=index.get(b)
      return {id,a,b,revision,changedAt:changedAt.toISOString(),login,stale:!left||!right||stamp(left,right)!==old}
    })
    return {cards:cards.map(row=>({...row,version:hash(row)})),rules,exclusions}
  },{isolationLevel:'RepeatableRead',timeout:30000})
}
const int=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0&&n<=2147483647?n:fail('Некорректная версия.',400)
function text(s:unknown,max:number){
  if(typeof s!=='string'||!s.trim()||s.length>max||/[\u0000-\u001f]/u.test(s))return fail('Проверьте введённые значения.',400)
  return s.trim()
}
const snapshotOf=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue
export async function change(db:PrismaClient,actor:Actor,input:unknown,authorize:(tx:DB)=>Promise<Actor>){
  if(!input||typeof input!=='object')return fail('Проверьте запрос.',400)
  const body=input as Record<string,unknown>
  const op=text(body.op,20)
  const scope=body.scope==='*'&&['rule','remove'].includes(op)?'*':resolve(body.scope).key
  return db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM app_users WHERE id=${actor.id} FOR SHARE NOWAIT`
    const live=await authorize(tx)
    if(live.id!==actor.id||live.login!==actor.login)fail('Учётная запись изменилась.',403)
    let before:unknown=null,after:unknown=null,id=0,note=''
    if(op==='rule'||op==='remove'){
      const prev=body.id==null?null:await tx.dataMatchRule.findFirst({where:{scope,id:int(body.id),revision:int(body.revision)}})
      if(!prev&&(body.id!=null||op==='remove'))return fail('Словарь изменился. Обновите данные.')
      before=prev
      if(op==='remove'&&prev){
        id=prev.id
        await tx.dataMatchRule.delete({where:{id}})
        note='Удаление сокращения'
      }else{
        const term=dictionaryKey(text(body.term,64)),expansion=dictionaryKey(text(body.expansion,180))
        if(!term||!expansion||term===expansion||term.length>64||expansion.length>180||term.split(' ').length>6||
          !/^\p{L}[\p{L} ]*$/u.test(term)||!/^[\p{L} ]+$/u.test(expansion))return fail('Укажите разные текстовые значения. В сокращении допустимо до шести слов без чисел.',400)
        const data={term,expansion,scope,actor:live.id}
        const row=prev?await tx.dataMatchRule.update({where:{id:prev.id},data:{...data,revision:{increment:1}}}):
          await tx.dataMatchRule.create({data})
        after=row;id=row.id;note=prev?'Изменение сокращения':'Добавление сокращения'
      }
    }else if(op==='exclude'){
      const a=text(body.a,180),b=text(body.b,180)
      if(a>=b)return fail('Нужны две разные карточки в порядке идентификаторов.',400)
      const cards=await resolve(scope).read(tx,[a,b])
      const left=cards.find(c=>c.id===a),right=cards.find(c=>c.id===b)
      if(!left||!right||cards.length!==2||hash(left)!==body.first||hash(right)!==body.second) return fail('Карточки изменились. Обновите список.')
      const prev=await tx.dataMatchExclusion.findUnique({where:{scope_a_b:{scope,a,b}}})
      if(prev&&(prev.stamp===stamp(left,right)||prev.revision!==body.revision))return fail('Решение уже изменено. Обновите список.')
      if(!prev&&body.revision!=null)return fail('Исключение уже отменено. Обновите список.')
      before=prev
      const data={scope,a,b,stamp:stamp(left,right),actor:live.id,login:live.login}
      const row=prev?await tx.dataMatchExclusion.update({where:{id:prev.id},data:{...data,revision:{increment:1}}}):
        await tx.dataMatchExclusion.create({data})
      id=row.id;after=row;note='Не является дублем'
    }else if(op==='restore'){
      const prev=await tx.dataMatchExclusion.findFirst({where:{id:int(body.id),revision:int(body.revision),scope}})
      if(!prev)return fail('Исключение изменилось. Обновите список.')
      id=prev.id;before=prev
      await tx.dataMatchExclusion.delete({where:{id}})
      note='Отмена исключения'
    }else return fail('Действие не поддерживается.',400)
    const event=await tx.auditLog.create({data:{
      category:'DATA',action:after?before?'UPDATE':'CREATE':'DELETE',result:'SUCCESS',entityId:id,
      entityType:op==='rule'||op==='remove'?'DataMatchRule':'DataMatchExclusion',
      actorUserId:live.id,actorEmail:live.email,actorAuthType:live.authType,actorLogin:live.login,
      resourceKey:'admin.data.duplicates',method:'POST',route:'/api/admin/data/change',note:note+' · '+scope,
      ...(before?{beforeData:snapshotOf(before)}:{}),...(after?{afterData:snapshotOf(after)}:{})
    },select:{id:true}})
    return {auditId:event.id}
  },{isolationLevel:'Serializable',timeout:12000})
}
