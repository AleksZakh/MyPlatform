import {defineEventHandler,readBody} from 'h3'
import {prisma} from '~~/server/utils/prisma'
import {admin,protect,secretFor} from '~~/server/services/lab/duplicates/access'
import {preview} from '~~/server/services/lab/duplicates/service'
export default defineEventHandler(event=>protect(async()=>{
  const actor=await admin(event)
  return preview(prisma,actor,secretFor(event),await readBody(event))
}))
