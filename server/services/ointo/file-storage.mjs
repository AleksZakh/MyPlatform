// No HTTP input is ever used as a filesystem path. Importer will create immutable blobs.
import path from 'node:path';
import { constants } from 'node:fs';
import { lstat, realpath, open } from 'node:fs/promises';

const types = Object.freeze({pdf:'application/pdf',jpg:'image/jpeg',png:'image/png',webp:'image/webp',doc:'application/msword',xls:'application/vnd.ms-excel',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
const images = new Set(['jpg','png','webp']);
export class StorageError extends Error {
  constructor(code) { super(code); this.name='StorageError'; this.code=code; }
}
const fail = code => { throw new StorageError(code); };
const within = (base, candidate) => candidate === base || candidate.startsWith(base === '/' ? '/' : base + path.sep);
const overlaps = (a,b) => within(a,b) || within(b,a);
export function contentType(extension) {
  if (typeof extension !== 'string' || !Object.hasOwn(types, extension)) fail('INVALID_METADATA');
  return types[extension];
}
export function isImage(extension) { return images.has(extension); }
export function keyForHash(hash) {
  if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) fail('INVALID_METADATA');
  return `${hash.slice(0,2)}/${hash.slice(2,4)}/${hash}`;
}
export function configuredRoot(env=process.env) {
  const raw = env.OINTO_FILES_ROOT;
  if (!raw || !raw.trim()) return null;
  if (!path.isAbsolute(raw) || raw !== path.resolve(raw) || raw.includes('\0')) fail('INVALID_STORAGE_ROOT');
  const lab=path.resolve(env.LAB_FILES_ROOT || '/var/www/uploads-storage/files');
  if (overlaps('/var/www',raw) || overlaps(lab,raw)) fail('INVALID_STORAGE_ROOT');
  return raw;
}
async function secureDir(p) {
  const st=await lstat(p);
  if (!st.isDirectory() || st.isSymbolicLink() || (st.mode & 0o027) !== 0 || await realpath(p) !== p) fail('UNSAFE_STORAGE_PATH');
}
export async function rootInfo(env=process.env) {
  const root=configuredRoot(env);
  if (!root) return null;
  try {
    await secureDir(root);
    const lab=path.resolve(env.LAB_FILES_ROOT || '/var/www/uploads-storage/files');
    // If LAB_FILES_ROOT is a symlink, also reject overlap with its resolved target.
    let labReal;
    try { labReal=await realpath(lab); } catch(e) { if(e?.code!=='ENOENT') throw e; }
    if (labReal && overlaps(root,labReal)) fail('INVALID_STORAGE_ROOT');
    await secureDir(path.join(root,'blobs'));
    return root;
  } catch(e) {
    if(e instanceof StorageError) throw e;
    fail('STORAGE_UNAVAILABLE');
  }
}
export async function storageStatus(env=process.env) {
  try { return (await rootInfo(env)) ? 'AVAILABLE' : 'UNCONFIGURED'; }
  catch { return 'UNAVAILABLE'; }
}
// NOT_SCANNED files never share the namespace used by older releases.
export function scanAccess(blob,env=process.env) {
  const fields=[blob.scannedAt,blob.scanEngine,blob.scanEvidenceSha256];
  if(blob.scanStatus==='NOT_SCANNED' && fields.every(v=>v===null)) {
    const downloadAllowed=env.OINTO_ALLOW_UNSCANNED_DOWNLOADS==='true';
    return {scanStatus:'NOT_SCANNED',downloadAllowed,previewAllowed:downloadAllowed&&env.OINTO_ALLOW_UNSCANNED_PREVIEWS==='true'};
  }
  if(blob.scanStatus==='SCANNED' && fields.every(v=>v!==null&&v!==undefined) && typeof blob.scanEngine==='string' && blob.scanEngine.trim() && /^[0-9a-f]{64}$/.test(blob.scanEvidenceSha256) && Number.isFinite(new Date(blob.scannedAt).getTime())) {
    return {scanStatus:'SCANNED',downloadAllowed:true,previewAllowed:true};
  }
  fail('INVALID_SCAN_METADATA');
}
// Preview is a separate opt-in. The original PDF is never served inline, and
// Office documents are not passed to a server-side conversion engine.
export const MAX_PREVIEW_BYTES = 64 * 1024 * 1024;
export function attachmentPreviewKind(blob,env=process.env) {
  const access=scanAccess(blob,env),bytes=Number(blob.bytes);
  if(!access.previewAllowed||!Number.isSafeInteger(bytes)||bytes<=0||bytes>MAX_PREVIEW_BYTES)return 'DOWNLOAD';
  return isImage(blob.extension)?'IMAGE':blob.extension==='pdf'?'PDF':'DOWNLOAD';
}
export function matchesPreviewSignature(extension,header) {
  if(!Buffer.isBuffer(header))return false;
  if(extension==='pdf')return header.subarray(0,5).equals(Buffer.from('%PDF-'));
  if(extension==='jpg')return header.length>=3&&header[0]===0xff&&header[1]===0xd8&&header[2]===0xff;
  if(extension==='png')return header.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if(extension==='webp')return header.length>=12&&header.subarray(0,4).equals(Buffer.from('RIFF'))&&header.subarray(8,12).equals(Buffer.from('WEBP'));
  return false;
}
export async function checkPreviewSignature(handle,extension) {
  const header=Buffer.alloc(12);
  const {bytesRead}=await handle.read(header,0,header.length,0);
  if(!matchesPreviewSignature(extension,header.subarray(0,bytesRead)))fail('INVALID_PREVIEW_FORMAT');
}
export async function openBlob(blob,env=process.env) {
  return openAt(blob,env,false);
}
export async function openUnscannedBlob(blob,env=process.env) {
  const access=scanAccess(blob,env);
  if(access.scanStatus!=='NOT_SCANNED'||!access.downloadAllowed) fail('UNSCANNED_BLOCKED');
  return openAt(blob,env,true);
}
async function openAt(blob,env,unscanned) {
  const key=keyForHash(blob.sha256);
  if(blob.relativeKey!==key) fail('INVALID_METADATA');
  contentType(blob.extension);
  const bytes=Number(blob.bytes);
  if(!Number.isSafeInteger(bytes)||bytes<=0||String(bytes)!==String(blob.bytes)) fail('INVALID_METADATA');
  const root=await rootInfo(env);
  if(!root) fail('STORAGE_UNCONFIGURED');
  const base=unscanned?path.join(root,'quarantine','unscanned'):path.join(root,'blobs');
  const p=path.join(base,key);
  let handle;
  try {
    if(unscanned) { await secureDir(path.join(root,'quarantine')); await secureDir(base); }
    await secureDir(path.dirname(path.dirname(p)));
    await secureDir(path.dirname(p));
    // O_NONBLOCK also avoids hanging on a non-regular file such as a FIFO.
    handle=await open(p, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const st=await handle.stat();
    if(!st.isFile() || (st.mode & 0o037)!==0 || st.size!==bytes || await realpath(p)!==p) fail('BLOB_INTEGRITY_ERROR');
    return {handle,bytes};
  } catch(e) {
    if(handle) await handle.close().catch(()=>{});
    if(e instanceof StorageError) throw e;
    fail('BLOB_UNAVAILABLE');
  }
}
export function disposition(name,extension,inline=false) {
  contentType(extension);
  // Preserve original name in DB, sanitize only the HTTP suggested filename.
  const fallback=`document.${extension}`;
  let safe=Array.from(String(name??'').replace(/[\u0000-\u001f\u007f-\u009f/\\:*?"<>|\u202a-\u202e\u2066-\u2069]/g,'_').trim()).slice(0,180).join('');
  if (safe && !safe.toLowerCase().endsWith('.'+extension) && !(extension==='jpg' && /\.(jpeg|jfif)$/i.test(safe))) safe += '.'+extension;
  let utf8;
  try { utf8=encodeURIComponent(safe || fallback).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase()); }
  catch { utf8=fallback; }
  return `${inline&&isImage(extension)?'inline':'attachment'}; filename="${fallback}"; filename*=UTF-8''${utf8}`;
}

// Integrity check at upload time. Does not expose a reader or modify access settings.
export async function verifyStoredPdf(meta, submitted) {
  if(meta.extension!=='pdf'||!Buffer.isBuffer(submitted)||submitted.length!==Number(meta.bytes)) fail('INVALID_METADATA');
  const {scanStatus}=scanAccess(meta);
  const {handle}=await openAt(meta,process.env,scanStatus==='NOT_SCANNED');
  try {
    if(!(await handle.readFile()).equals(submitted))fail('BLOB_INTEGRITY_ERROR');
  } finally { await handle.close(); }
}
