import {defineEventHandler,getQuery} from 'h3'
import {inbox} from '../../../services/ointo/reminders'
export default defineEventHandler(event=>{
  const id=getQuery(event).notice
  return inbox(event,id===undefined?undefined:typeof id==='string'?id:'')
})
