import {defineNitroPlugin} from 'nitropack/runtime';
import {prisma} from '../utils/prisma';
import {logExpiredGrants} from '../services/lab/reviewed-documents/temporary-access';
export default defineNitroPlugin(app=>{if(import.meta.prerender)return;let busy=false;const tick=async()=>{if(busy)return;busy=true;try{await logExpiredGrants(prisma);}catch(e){console.warn('[RRD temporary access] Не удалось зарегистрировать окончание замещения.',(e as {code?:string})?.code||'ERROR');}finally{busy=false;}};const timer=setInterval(()=>void tick(),60000);timer.unref();void tick();app.hooks.hook('close',()=>clearInterval(timer));});
