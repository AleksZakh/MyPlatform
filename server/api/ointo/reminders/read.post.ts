import {createError,defineEventHandler,getHeader,readBody} from 'h3'
import {markRead} from '../../../services/ointo/reminders'
export default defineEventHandler(async event=>{
  if(getHeader(event,'x-oito-inbox')!=='1')throw createError({statusCode:400})
  const body=await readBody(event)
  if(typeof body?.id!=='string')throw createError({statusCode:400})
  return markRead(event,body.id)
})
