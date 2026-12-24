import {getHeader,setHeader,createError,type H3Event} from 'h3'
import {getAccessActor} from '~~/server/services/access-control.service'
import {accessSubject} from '~~/server/services/access-subject'
import {prisma} from '~~/server/utils/prisma'
import {fail,type DB} from './catalog'
import type {Actor} from './service'
export async function admin(event:H3Event,db:DB=prisma):Promise<Actor>{
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked||accessSubject(event)!==undefined)fail('Доступ запрещён.',403)
  const {user,isSystemAdmin}=await getAccessActor(event,db)
  if(!isSystemAdmin||!user.login||!await db.user.findFirst({where:{id:user.id,status:'ACTIVE',deletedAt:null},select:{id:true}}))
    fail('Доступ разрешён только системному администратору.',403)
  return {id:user.id,login:user.login,email:user.email||user.login,authType:user.authType}
}
export function secretFor(event:H3Event){
  if(getHeader(event,'x-space-merge')!=='1'||getHeader(event,'content-type')?.split(';')[0]?.trim().toLowerCase()!=='application/json'||
    ['cross-site','same-site'].includes(getHeader(event,'sec-fetch-site')||''))fail('Откройте окно в Space и повторите проверку.',403)
  if(Number(getHeader(event,'content-length'))>256000)fail('Слишком большой запрос.',413)
  return String(useRuntimeConfig(event).session?.password||process.env.NUXT_SESSION_PASSWORD||'')
}
export async function protect<T>(fn:()=>Promise<T>):Promise<T>{
  try{return await fn()}catch(e:unknown){
    const err=e as {statusCode?:number;code?:string;meta?:{code?:string}}
    if(err.statusCode&&err.statusCode<500)throw e
    if(['P2034','P2028','P2002','P2003','P2025'].includes(err.code||'')||['55P03','40001','40P01','57014'].includes(err.meta?.code||'')){
      fail('Конфликт данных или параллельная запись. Обновите список и проверьте связи заново.')
    }
    if(err.statusCode===503)throw e
    console.error('[lab.handbook.merge]',err.code,err.meta?.code)
    throw createError({statusCode:500,message:'Не удалось подтвердить результат. Обновите список и проверьте журнал.'})
  }
}
