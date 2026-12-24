import {defineEventHandler,readBody} from 'h3'
import {prisma} from '~~/server/utils/prisma'
import {admin,protect,secretFor} from '~~/server/services/lab/duplicates/access'
import {connections} from '~~/server/services/data-admin/links'
export default defineEventHandler(event=>protect(async()=>{
  await admin(event)
  secretFor(event)
  return connections(prisma,await readBody(event))
}))
