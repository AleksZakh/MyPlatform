export type AttachmentKind = 'DOCUMENT'|'PHOTO'|'CERTIFICATE';
export type StorageStatus = 'AVAILABLE'|'UNCONFIGURED'|'UNAVAILABLE';
export interface AttachmentRow { id:number; kind:AttachmentKind; originalName:string; extension:string; mimeType:string; bytes:string; createdAt:string; previewKind:'IMAGE'|'PDF'|'DOWNLOAD'; scanStatus:'SCANNED'|'NOT_SCANNED'; downloadAllowed:boolean }
export interface AttachmentState {status:'loading'|'ready'|'error';data:AttachmentRow[];storageStatus:StorageStatus|null;error:string}
export function validId(id:unknown):boolean;
export function listUrl(assetId:number):string;
export function contentUrl(assetId:number,row:AttachmentRow,preview?:boolean):string;
export function canPreview(row:AttachmentRow):boolean;
export function parseAttachments(value:unknown):{storageStatus:StorageStatus;data:AttachmentRow[]};
export function selectAttachments(rows:AttachmentRow[],kind:AttachmentKind,query?:string):AttachmentRow[];
export function formatBytes(bytes:string):string;
export function formatAttachmentDate(value:string):string;
export function attachmentError(error:unknown):string;
export function createAttachmentLoader(request:(url:string,signal:AbortSignal)=>Promise<unknown>, update:(state:AttachmentState)=>void):{load(assetId:number):Promise<void>;cancel():void};
