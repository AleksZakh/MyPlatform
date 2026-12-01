import {sendFilePreview} from '../../services/file-preview';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { chatActor } from '../../services/chat/service';
import { sharedLabFile } from '../../services/chat/share-target';
import { parseShareTarget, contentDisposition } from '../../../shared/utils/chat-share';
export default defineEventHandler(async event => {
  await chatActor(event);
  const q = getQuery(event), t = parseShareTarget(q.kind, q.id);
  if (!t || !['lab-sampling-file','lab-quality-file','lab-protocol-file','lab-attachment'].includes(t.kind)) throw createError({ statusCode: 400 });
  const f = await sharedLabFile(event, t);
  const h = await open(f.file, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => { throw createError({ statusCode: 404 }); });
  try {
    const st = await h.stat(); if (!st.isFile()) throw createError({ statusCode: 404 });
    if(q.preview==='1')return await sendFilePreview(event,h,f.name,st.size);
    setHeader(event, 'Content-Type', 'application/octet-stream'); setHeader(event, 'Content-Disposition', contentDisposition(f.name));
    setHeader(event, 'Content-Length', st.size); setHeader(event, 'Cache-Control', 'private, no-store'); setHeader(event, 'X-Content-Type-Options', 'nosniff'); setHeader(event, 'Content-Security-Policy', "sandbox; default-src 'none'");
    return sendStream(event, h.createReadStream());
  } catch (e) { await h.close().catch(() => {}); throw e; }
});
