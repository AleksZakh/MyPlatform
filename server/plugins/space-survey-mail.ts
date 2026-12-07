import { defineNitroPlugin } from 'nitropack/runtime';
import { processSurveyMail } from '../services/space-survey-mail';
export default defineNitroPlugin(nitro=>{
 const timer=setInterval(()=>void processSurveyMail().catch(()=>console.warn('[Space Surveys] Не удалось обработать очередь опросов.')),30000);timer.unref();
 nitro.hooks.hook('close',()=>clearInterval(timer));
});
