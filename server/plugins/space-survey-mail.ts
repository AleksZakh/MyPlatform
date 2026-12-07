import { defineNitroPlugin } from 'nitropack/runtime';
import { processSurveyMail } from '../services/space-survey-mail';
import { processSurveyChatInvites } from '../services/space-survey-chat';
export default defineNitroPlugin(nitro=>{
 const timer=setInterval(()=>void processSurveyMail().catch(()=>console.warn('[Space Surveys] Не удалось обработать очередь опросов.')),30000);timer.unref();
 const chatTimer=setInterval(()=>void processSurveyChatInvites().catch(()=>console.warn('[Space Surveys] Не удалось обработать приглашения в чат.')),5000);chatTimer.unref();
 nitro.hooks.hook('close',()=>{clearInterval(timer);clearInterval(chatTimer);});
});
