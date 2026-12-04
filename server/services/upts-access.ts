import { createError, type H3Event } from 'h3';
import { workActor } from './work/access';
async function resolveActor(event: H3Event) {
  const actor = await workActor(event);
  if (actor.uptsAccessUnavailable) throw createError({ statusCode: 503, message: 'Не удалось проверить членство в группах УПТС в Active Directory. Повторите позже.', data: { code: 'AD_GROUP_ACCESS_UNVERIFIED' } });
  if (!actor.uptsMember) throw createError({ statusCode: 403, message: 'Для доступа нужны членство в подразделении или группе УПТС и право просмотра УПТС в центре администрирования.', data: { code: 'UPTS_MEMBERSHIP_REQUIRED' } });
  await actor.requireUpts();
  return actor;
}

// Cache only within this request; the next request always rechecks grants/membership.
const requests=new WeakMap<H3Event,ReturnType<typeof resolveActor>>();
export function uptsActor(event:H3Event){let result=requests.get(event);if(!result){result=resolveActor(event);requests.set(event,result);}return result;}
