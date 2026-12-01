import {chatActor} from '../../services/chat/service';
import {resolveShareTarget,requireShareRecipient} from '../../services/chat/share-target';
import {parseShareTarget,positiveShareId} from '../../../shared/utils/chat-share';
export default defineEventHandler(async event=>{
 await chatActor(event);const q=getQuery(event),t=parseShareTarget(q.kind,q.id),recipientId=positiveShareId(q.recipientId);
 if(!t||!recipientId)throw createError({statusCode:400});
 await resolveShareTarget(event,t);await requireShareRecipient(event,t,recipientId);return {allowed:true};
});
