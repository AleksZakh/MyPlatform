import { chatActor } from '../../services/chat/service';
import { resolveShareTarget } from '../../services/chat/share-target';
import { parseShareTarget } from '../../../shared/utils/chat-share';
export default defineEventHandler(async event => {
  await chatActor(event);
  const q = getQuery(event), t = parseShareTarget(q.kind, q.id);
  if (!t) throw createError({ statusCode: 400, message: 'Некорректная ссылка Space.' });
  return { destination: await resolveShareTarget(event, t) };
});
