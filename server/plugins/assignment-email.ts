import {defineNitroPlugin} from 'nitropack/runtime';
import {processAssignmentEmails} from '../services/assignment-email';
export default defineNitroPlugin(app=>{
 let busy=false;
 const tick=async()=>{if(busy)return;busy=true;try{await processAssignmentEmails();}catch{console.error('[Space assignments] Не удалось обработать почту назначений. Проверьте БД и миграции.');}finally{busy=false;}};
 const timer=setInterval(()=>void tick(),30000);timer.unref();app.hooks.hook('close',()=>clearInterval(timer));
});
