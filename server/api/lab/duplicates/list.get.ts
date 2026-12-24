import {defineEventHandler,getQuery} from 'h3'
import {prisma} from '~~/server/utils/prisma'
import {isDirectory} from '~~/shared/lab-duplicates'
import {directory,fail} from '~~/server/services/lab/duplicates/catalog'
import {admin,protect} from '~~/server/services/lab/duplicates/access'
export default defineEventHandler(event=>protect(async()=>{
  await admin(event)
  const kind=getQuery(event).kind
  if(!isDirectory(kind))return fail('Неизвестный справочник.',400)
  return prisma.$transaction(tx=>directory(tx,kind),{isolationLevel:'RepeatableRead',timeout:15000})
}))
