import path from 'node:path';
import { mkdir, lstat, realpath, open, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { createError, type H3Event } from 'h3';
import { CHAT_MAX_FILE_BYTES, CHAT_UUID } from '../../../shared/utils/chat-share';
// NOT inside /files, public, source checkout or releases. Admin must not map this directory in nginx.
export const chatFilesRoot = path.resolve(process.env.CHAT_FILES_ROOT || path.join(process.env.LAB_FILES_ROOT || '/var/www/uploads-storage/files', '..', 'chat'));
async function directory(create: boolean) {
  if (chatFilesRoot === '/' || [path.resolve(process.env.LAB_FILES_ROOT || '/var/www/uploads-storage/files'), '/var/www/space', '/var/www/html', path.resolve(process.cwd())].some(root => chatFilesRoot === root || chatFilesRoot.startsWith(root + path.sep))) throw new Error('Unsafe chat storage configuration');
  if (create) await mkdir(chatFilesRoot, { recursive: true, mode: 0o750 });
  const st = await lstat(chatFilesRoot);
  if (!st.isDirectory() || st.isSymbolicLink() || await realpath(chatFilesRoot) !== chatFilesRoot) throw new Error('Unsafe chat storage root');
  return chatFilesRoot;
}
export async function receiveChatFile(event: H3Event, expected: number) {
  if (!Number.isSafeInteger(expected) || expected < 1 || expected > CHAT_MAX_FILE_BYTES) throw createError({ statusCode: 413, message: 'Файл должен быть не больше 25 МБ.' });
  const storageKey = randomUUID(), destination = path.join(await directory(true), storageKey);
  const handle = await open(destination, 'wx', 0o640);
  const hash = createHash('sha256'); let size = 0;
  const timer = setTimeout(() => event.node.req.destroy(new Error('Upload timed out')), 120_000); timer.unref();
  try {
    for await (const chunk of event.node.req) {
      const b = Buffer.from(chunk); size += b.length;
      if (size > expected || size > CHAT_MAX_FILE_BYTES) throw createError({ statusCode: 413, message: 'Превышен размер файла.' });
      hash.update(b);
      let offset = 0;
      while (offset < b.length) { const n = (await handle.write(b, offset, b.length - offset)).bytesWritten; if (!n) throw new Error('Write failed'); offset += n; }
    }
    if (size !== expected) throw createError({ statusCode: 400, message: 'Файл передан не полностью.' });
    await handle.sync();
    return { storageKey, size, sha256: hash.digest('hex') };
  } catch (e) { await handle.close().catch(() => {}); await unlink(destination).catch(() => {}); throw e; }
  finally { clearTimeout(timer); await handle.close().catch(() => {}); }
}
export async function openChatFile(key: string, size: number) {
  if (!CHAT_UUID.test(key)) throw new Error('Invalid storage key');
  const handle = await open(path.join(await directory(false), key), constants.O_RDONLY | constants.O_NOFOLLOW);
  try { const st = await handle.stat(); if (!st.isFile() || st.size !== size) throw new Error('Missing or damaged chat file'); return handle; }
  catch (e) { await handle.close().catch(() => {}); throw e; }
}
export async function removeUnreferencedChatFile(key: string) {
  if (!CHAT_UUID.test(key)) throw new Error('Invalid storage key');
  await unlink(path.join(await directory(false), key));
}
