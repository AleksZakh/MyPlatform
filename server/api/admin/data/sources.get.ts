import {linkScope} from '~~/server/services/data-admin/links'
import {defineEventHandler} from 'h3'
import {admin,protect} from '~~/server/services/lab/duplicates/access'
import {registry} from '~~/server/services/data-admin/sources'
export default defineEventHandler(event=>protect(async()=>{
  await admin(event)
  return [...registry().values()].map(({read,...s})=>({...s,links:linkScope({...s,read})}))
}))
