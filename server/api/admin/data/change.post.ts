import {defineEventHandler,readBody} from 'h3'
import {prisma} from '~~/server/utils/prisma'
import {admin,protect,secretFor} from '~~/server/services/lab/duplicates/access'
import {change} from '~~/server/services/data-admin/service'
export default defineEventHandler(event=>protect(async()=>{
  const actor=await admin(event)
  secretFor(event)
  return change(prisma,actor,await readBody(event),tx=>admin(event,tx))
}))
