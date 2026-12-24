import {defineEventHandler,readBody} from 'h3'
import {prisma} from '~~/server/utils/prisma'
import {admin,protect,secretFor} from '~~/server/services/lab/duplicates/access'
import {perform} from '~~/server/services/lab/duplicates/service'
export default defineEventHandler(event=>protect(async()=>{
  const actor=await admin(event)
  return perform(prisma,actor,secretFor(event),await readBody(event),tx=>admin(event,tx))
}))
