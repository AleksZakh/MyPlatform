import {defineEventHandler,createError,getQuery} from 'h3'
import {preview} from '../../../services/ointo/reminders'
import {plus} from '../../../services/ointo/reminder-policy'
import {moscowDay} from '../../../../shared/ointo-metrology'
import {tripDay} from '../../../../shared/utils/diagnostic-trips'
export default defineEventHandler(async event=>{
  const today=moscowDay(),day=getQuery(event).day??today
  if(!tripDay(day)||day<today||day>plus(today,365))throw createError({statusCode:400,message:'Выберите дату в пределах года.'})
  return preview(event,day)
})
