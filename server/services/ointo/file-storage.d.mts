import type { FileHandle } from 'node:fs/promises';
export class StorageError extends Error { code: string; constructor(code:string); }
export function contentType(extension:string):string;
export function isImage(extension:string):boolean;
export function keyForHash(hash:string):string;
export function configuredRoot(env?:NodeJS.ProcessEnv):string|null;
export function rootInfo(env?:NodeJS.ProcessEnv):Promise<string|null>;
export function storageStatus(env?:NodeJS.ProcessEnv):Promise<'AVAILABLE'|'UNCONFIGURED'|'UNAVAILABLE'>;
export function openBlob(blob:{sha256:string;relativeKey:string;extension:string;bytes:bigint|number|string},env?:NodeJS.ProcessEnv):Promise<{handle:FileHandle;bytes:number}>;
export type ScanMetadata = {scanStatus:string;scannedAt:Date|string|null;scanEngine:string|null;scanEvidenceSha256:string|null};
export function scanAccess(blob:ScanMetadata,env?:NodeJS.ProcessEnv):{scanStatus:'SCANNED'|'NOT_SCANNED';downloadAllowed:boolean;previewAllowed:boolean};
export function openUnscannedBlob(blob:ScanMetadata & {sha256:string;relativeKey:string;extension:string;bytes:bigint|number|string},env?:NodeJS.ProcessEnv):Promise<{handle:FileHandle;bytes:number}>;
export function disposition(name:string,extension:string,inline?:boolean):string;

export const MAX_PREVIEW_BYTES:number;
export function attachmentPreviewKind(blob:ScanMetadata & {bytes:bigint|number|string;extension:string},env?:NodeJS.ProcessEnv):'IMAGE'|'PDF'|'DOWNLOAD';
export function matchesPreviewSignature(extension:string,header:Buffer):boolean;
export function checkPreviewSignature(handle:FileHandle,extension:string):Promise<void>;
export function verifyStoredPdf(meta:ScanMetadata & {sha256:string;relativeKey:string;extension:string;bytes:bigint},submitted:Buffer):Promise<void>;
