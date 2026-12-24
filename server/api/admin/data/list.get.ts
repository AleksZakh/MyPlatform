import {defineEventHandler,getQuery} from 'h3'
import {prisma} from '~~/server/utils/prisma'
import {admin,protect} from '~~/server/services/lab/duplicates/access'
import {snapshot} from '~~/server/services/data-admin/service'
export default defineEventHandler(event=>protect(async()=>{
  await admin(event)
  return snapshot(prisma,getQuery(event).scope)
}))
