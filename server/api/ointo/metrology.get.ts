import { createError, defineEventHandler, setHeader } from 'h3'
import { requirePermission } from '../../services/access-control.service'
import { OINTO_REGISTRY_RESOURCE } from '../../../shared/ointo-registry'
import { moscowDay } from '../../../shared/ointo-metrology'
import { schedulesForDay } from '../../services/ointo/schedules'

export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)throw createError({statusCode:401})
  const actor=await requirePermission(event,'ointo.section','VIEW')
  await requirePermission(event,OINTO_REGISTRY_RESOURCE,'VIEW')
  const today=moscowDay()
  return {canPreviewReminders:actor.isSystemAdmin,today,rows:await schedulesForDay(today)}
})
