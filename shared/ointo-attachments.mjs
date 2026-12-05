// UI contract for OINTO v0.6c.2. URLs are built only from validated positive IDs.
const kinds = new Set(['DOCUMENT', 'PHOTO', 'CERTIFICATE']);
const statuses = new Set(['AVAILABLE', 'UNCONFIGURED', 'UNAVAILABLE']);
const imageExtensions = new Set(['jpg', 'png', 'webp']);
const extensions = new Set(['pdf','jpg','png','webp','doc','docx','xls','xlsx']);
export const validId = id => Number.isInteger(id) && id > 0 && id <= 2147483647;
export function listUrl(assetId) {
  if (!validId(assetId)) throw new Error('Invalid asset id');
  return `/api/ointo/registry/${assetId}/attachments`;
}
export function contentUrl(assetId, row, preview = false) {
  if (!validId(row?.id)) throw new Error('Invalid attachment id');
  if(row.downloadAllowed!==true) throw new Error('Download blocked');
  if (preview && !canPreview(row)) throw new Error('Invalid preview');
  return `${listUrl(assetId)}/${row.id}/content${preview ? '?preview=1' : ''}`;
}
export function canPreview(row) {
  return row?.downloadAllowed === true && ['SCANNED','NOT_SCANNED'].includes(row.scanStatus) && ((row.previewKind === 'IMAGE' && imageExtensions.has(row.extension)) || (row.previewKind === 'PDF' && row.extension === 'pdf'));
}
export function parseAttachments(value) {
  if (!value || !statuses.has(value.storageStatus) || !Array.isArray(value.data)) throw new Error('Invalid attachment response');
  const seen = new Set();
  const data = value.data.map(row => {
    if (!row || !validId(row.id) || seen.has(row.id) || !kinds.has(row.kind) ||
        typeof row.originalName !== 'string' || !extensions.has(row.extension) ||
        typeof row.mimeType !== 'string' || typeof row.bytes !== 'string' || !/^[1-9]\d*$/.test(row.bytes) ||
        !Number.isSafeInteger(Number(row.bytes)) || typeof row.createdAt !== 'string' ||
        !Number.isFinite(Date.parse(row.createdAt)) || !['IMAGE','PDF','DOWNLOAD'].includes(row.previewKind) ||
        !['SCANNED','NOT_SCANNED'].includes(row.scanStatus) || typeof row.downloadAllowed !== 'boolean' ||
        (row.scanStatus === 'SCANNED' && row.downloadAllowed !== true) ||
        (row.previewKind !== 'DOWNLOAD' && !canPreview(row))) throw new Error('Invalid attachment metadata');
    seen.add(row.id);
    // Discard unrecognized fields including any URL/path supplied by a response.
    return {id:row.id,kind:row.kind,originalName:row.originalName,extension:row.extension,mimeType:row.mimeType,bytes:row.bytes,createdAt:row.createdAt,previewKind:row.previewKind,scanStatus:row.scanStatus,downloadAllowed:row.downloadAllowed};
  });
  return {storageStatus:value.storageStatus,data};
}
export function selectAttachments(rows,kind,query='') {
  const q=query.trim().toLocaleLowerCase('ru-RU');
  return rows.filter(row=>row.kind===kind && (!q || row.originalName.toLocaleLowerCase('ru-RU').includes(q) || row.extension.includes(q)));
}
export function formatBytes(bytes) {
  const n=Number(bytes);
  if (!Number.isSafeInteger(n)||n<=0) return '—';
  if (n<1024) return `${n} Б`;
  const fmt=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
  return n<1048576 ? `${fmt.format(n/1024)} КиБ` : n<1073741824 ? `${fmt.format(n/1048576)} МиБ` : `${fmt.format(n/1073741824)} ГиБ`;
}
export function formatAttachmentDate(value) {
  const d=new Date(value);
  if (!Number.isFinite(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'2-digit',year:'numeric'}).format(d);
}
export function attachmentError(error) {
  const status=error?.statusCode ?? error?.status ?? error?.response?.status;
  if(status===401) return 'Сессия завершена. Войдите в Space повторно.';
  if(status===403) return 'Нет права просмотра вложений оборудования.';
  if(status===404) return 'Карточка или файловый API недоступны. Проверьте актуальность приложения.';
  return 'Не удалось загрузить вложения. Повторите запрос. Если ошибка сохраняется, администратору необходимо проверить файловый API и миграцию БД.';
}
// Invalidate an earlier request even if transport does not honour AbortSignal.
export function createAttachmentLoader(request, update) {
  let generation=0,controller=null;
  function cancel() { ++generation;controller?.abort();controller=null; }
  async function load(assetId) {
    cancel();const g=generation;const c=new AbortController();controller=c;
    update({status:'loading',data:[],storageStatus:null,error:''});
    try {
      const result=parseAttachments(await request(listUrl(assetId),c.signal));
      if(g===generation) update({status:'ready',...result,error:''});
    } catch(error) {
      if(g===generation) update({status:'error',data:[],storageStatus:null,error:attachmentError(error)});
    } finally { if(g===generation) controller=null; }
  }
  return {load,cancel};
}
