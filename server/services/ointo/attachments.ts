import { createError, getQuery, getRouterParam, sendStream, setHeader, type H3Event } from 'h3';
import { prisma } from '../../utils/prisma';
import { requirePermission } from '../access-control.service';
import { OINTO_REGISTRY_RESOURCE } from '../../../shared/ointo-registry';
import { contentType, disposition, attachmentPreviewKind, checkPreviewSignature, openBlob, openUnscannedBlob, scanAccess, storageStatus, StorageError } from './file-storage.mjs';

function idParam(event:H3Event,key:string) {
  const raw=getRouterParam(event,key) ?? '';
  const id=Number(raw);
  if(!/^\d{1,10}$/.test(raw)||!Number.isInteger(id)||id<=0||id>2147483647) throw createError({statusCode:400,message:'Некорректный идентификатор.'});
  return id;
}
async function authorize(event:H3Event) {
  setHeader(event,'Cache-Control','private, no-store, max-age=0');
  setHeader(event,'X-Content-Type-Options','nosniff');
  if(event.context.externalSessionRevoked) throw createError({statusCode:401});
  await requirePermission(event,'ointo.section','VIEW');
  await requirePermission(event,OINTO_REGISTRY_RESOURCE,'VIEW');
}
const scanSelect={scanStatus:true,scannedAt:true,scanEngine:true,scanEvidenceSha256:true} as const;
const blobSelect={sha256:true,relativeKey:true,bytes:true,extension:true,...scanSelect} as const;
export async function listAttachments(event:H3Event) {
  await authorize(event);
  const assetId=idParam(event,'id');
  if(!await prisma.ointoAsset.findUnique({where:{id:assetId},select:{id:true}})) throw createError({statusCode:404,message:'Оборудование не найдено.'});
  const rows=await prisma.ointoAssetAttachment.findMany({where:{assetId},select:{id:true,kind:true,originalName:true,createdAt:true,blob:{select:{bytes:true,extension:true,...scanSelect}}},orderBy:[{kind:'asc'},{id:'asc'}]});
  return {storageStatus:await storageStatus(),data:rows.map(r=>{
    const access=scanAccess(r.blob);
    return {id:r.id,kind:r.kind,originalName:r.originalName,createdAt:r.createdAt.toISOString(),bytes:String(r.blob.bytes),extension:r.blob.extension,mimeType:contentType(r.blob.extension),scanStatus:access.scanStatus,downloadAllowed:access.downloadAllowed,previewKind:attachmentPreviewKind(r.blob)};
  })};
}
export async function readAttachment(event:H3Event) {
  await authorize(event);
  const assetId=idParam(event,'id'),linkId=idParam(event,'linkId');
  // No direct lookup by hash; both IDs must identify the same attachment.
  const link=await prisma.ointoAssetAttachment.findFirst({where:{id:linkId,assetId},select:{originalName:true,blob:{select:blobSelect}}});
  if(!link) throw createError({statusCode:404,message:'Вложение не найдено.'});
  const access=scanAccess(link.blob);
  if(!access.downloadAllowed) throw createError({statusCode:403,message:'Антивирусная проверка файла не выполнена. Скачивание запрещено.',data:{code:'UNSCANNED_BLOCKED'}});
  const wantsPreview=getQuery(event).preview==='1';
  const previewKind=attachmentPreviewKind(link.blob);
  if(wantsPreview&&previewKind==='DOWNLOAD') throw createError({statusCode:403,message:'Предпросмотр этого файла не разрешён или не поддерживается.'});
  const inline=wantsPreview&&previewKind==='IMAGE';
  let opened:Awaited<ReturnType<typeof openBlob>>;
  try { opened=access.scanStatus==='NOT_SCANNED'?await openUnscannedBlob(link.blob):await openBlob(link.blob); }
  catch(error) {
    if(error instanceof StorageError) throw createError({statusCode:503,message:'Хранилище ОИНТО недоступно или файл не прошёл проверку.',data:{code:error.code}});
    throw error;
  }
  let stream:ReturnType<typeof opened.handle.createReadStream>|undefined;
  try {
    if(wantsPreview) {
      try { await checkPreviewSignature(opened.handle,link.blob.extension); }
      catch { throw createError({statusCode:422,message:'Формат файла не соответствует допустимому формату предпросмотра.'}); }
    }
    setHeader(event,'X-OINTO-Scan-Status',access.scanStatus);
    setHeader(event,'Content-Type',contentType(link.blob.extension));
    setHeader(event,'Content-Disposition',disposition(link.originalName,link.blob.extension,inline));
    setHeader(event,'Content-Length',opened.bytes);
    setHeader(event,'Cross-Origin-Resource-Policy','same-origin');
    setHeader(event,'Content-Security-Policy',"sandbox; default-src 'none'; frame-ancestors 'none'");
    setHeader(event,'Referrer-Policy','no-referrer');
    // PDF preview fetches bytes into the client renderer; direct responses remain attachments.
    stream=opened.handle.createReadStream({autoClose:true});
    return await sendStream(event,stream);
  } catch(error) {
    stream?.destroy();
    await opened.handle.close().catch(()=>{});
    throw error;
  }
}
