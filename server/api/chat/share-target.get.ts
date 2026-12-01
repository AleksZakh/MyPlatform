import { chatActor } from '../../services/chat/service';
import { resolveShareTarget,sharedLabFile,shareFileName } from '../../services/chat/share-target';
import { parseShareTarget } from '../../../shared/utils/chat-share';
export default defineEventHandler(async event => {
  await chatActor(event);
  const q = getQuery(event), t = parseShareTarget(q.kind, q.id);
  if (!t) throw createError({ statusCode: 400, message: 'Некорректная ссылка Space.' });
  const destination=await resolveShareTarget(event,t);
  const lab=['lab-sampling-file','lab-quality-file','lab-protocol-file','lab-attachment'].includes(t.kind);
  const name=lab?(await sharedLabFile(event,t)).name:await shareFileName(t);
  return {destination,...(name?{file:{name,url:destination}}:{})};
});
