import {IncomingMessage,ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {createEvent} from 'h3'
import {runReminders} from '../services/ointo/reminders'
import {policy} from '../services/ointo/reminder-policy'

export default defineNitroPlugin(app=>{
  if(process.env.NODE_ENV!=='production'||import.meta.dev)return
  try{if(policy().mode==='preview')return}
  catch{console.error('[ОИТО] Напоминания отключены. Проверьте OITO_REMINDER_*.');return}
  let busy=false
  async function tick(){
    if(busy)return
    busy=true
    const socket=new Socket()
    try{
      // Empty local request, no incoming identity. ACL checks use withAccessSubject.
      const req=new IncomingMessage(socket)
      req.url='/';req.method='GET';req.headers.host='localhost'
      await runReminders(createEvent(req,new ServerResponse(req)))
    }catch{console.warn('[ОИТО] Не удалось проверить сроки. Проверьте миграцию и доступ к БД.')}
    finally{socket.destroy();busy=false}
  }
  const timer=setInterval(tick,300000),first=setTimeout(tick,30000)
  timer.unref();first.unref()
  app.hooks.hook('close',()=>{clearInterval(timer);clearTimeout(first)})
})
