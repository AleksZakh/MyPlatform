import path from 'node:path';
import {constants} from 'node:fs';
import {open,lstat,realpath,unlink} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {createError} from 'h3';
import {MAX_REVIEW_PDF_BYTES} from '~~/shared/lab-reviewed-documents/attachments';
const keyPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.pdf$/;
const within=(a:string,b:string)=>b===a||b.startsWith(a===path.sep?a:a+path.sep);
const overlap=(a:string,b:string)=>within(a,b)||within(b,a);
export function reviewStorageRoot(env=process.env){
 const root=env.RRD_FILES_ROOT;if(!root)return null;
 const lab=path.resolve(env.LAB_FILES_ROOT||'/var/www/uploads-storage/files');
 const others=['/var/www',lab,path.resolve(env.WORK_PROJECT_FILES_ROOT||path.join(lab,'..','projects')),...(env.OINTO_FILES_ROOT?[path.resolve(env.OINTO_FILES_ROOT)]:[])];
 if(!path.isAbsolute(root)||path.resolve(root)!==root||others.some(p=>overlap(p,root)))throw Error('Небезопасный путь RRD_FILES_ROOT.');return root;
}
async function checkedRoot(){
 try{const root=reviewStorageRoot();if(!root)throw Error('unconfigured');const st=await lstat(root);if(!st.isDirectory()||st.isSymbolicLink()||await realpath(root)!==root||(st.mode&0o027)!==0)throw Error('unsafe root');
 const lab=path.resolve(process.env.LAB_FILES_ROOT||'/var/www/uploads-storage/files');
 for(const p of [lab,path.resolve(process.env.WORK_PROJECT_FILES_ROOT||path.join(lab,'..','projects')),...(process.env.OINTO_FILES_ROOT?[process.env.OINTO_FILES_ROOT]:[])]){let actual;try{actual=await realpath(p);}catch(e:any){if(e.code!=='ENOENT')throw e;}if(actual&&overlap(root,actual))throw Error('overlap');}return root;
 }catch{throw createError({statusCode:503,message:'Закрытое хранилище РРД не настроено или недоступно.'});}
}
export function pdfMetadata(name:string,data:Buffer){
 const safe=Array.from(name.normalize('NFC').replace(/[\\/\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'_').trim()).slice(0,180).join('');
 if(!/\.pdf$/i.test(safe)||data.length<8||data.length>MAX_REVIEW_PDF_BYTES||!data.subarray(0,5).equals(Buffer.from('%PDF-'))||!data.subarray(Math.max(0,data.length-2048)).includes(Buffer.from('%%EOF')))throw createError({statusCode:400,message:'Допускаются PDF до 10 МиБ с корректной сигнатурой.'});
 return {originalName:safe,sizeBytes:BigInt(data.length),sha256:createHash('sha256').update(data).digest('hex')};
}
export async function storeReviewPdf(name:string,data:Buffer){
 const meta=pdfMetadata(name,data),root=await checkedRoot(),storageKey=randomUUID()+'.pdf',p=path.join(root,storageKey);let handle;
 try{handle=await open(p,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);await handle.writeFile(data);await handle.sync();await handle.close();handle=undefined;const dir=await open(root,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);try{await dir.sync();}finally{await dir.close();}return {...meta,storageKey};}
 catch(e){if(handle){await handle.close().catch(()=>{});await unlink(p).catch(()=>{});}throw createError({statusCode:503,message:'Не удалось сохранить PDF в хранилище РРД.'});}
}
export async function loadReviewPdf(meta:{storageKey:string|null;sizeBytes:bigint|null;sha256:string|null}){
 if(!meta.storageKey||!keyPattern.test(meta.storageKey)||!meta.sizeBytes||meta.sizeBytes>BigInt(MAX_REVIEW_PDF_BYTES)||meta.sizeBytes<BigInt(1)||!meta.sha256||!/^([a-f0-9]{64})$/.test(meta.sha256))throw createError({statusCode:404,message:'PDF недоступен.'});
 const root=await checkedRoot();let h;try{h=await open(path.join(root,meta.storageKey),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);const s=await h.stat();if(!s.isFile()||(s.mode&0o077)!==0||BigInt(s.size)!==meta.sizeBytes)throw Error('size');const data=await h.readFile();if(BigInt(data.length)!==meta.sizeBytes||createHash('sha256').update(data).digest('hex')!==meta.sha256)throw Error('hash');return data;}catch{throw createError({statusCode:404,message:'PDF отсутствует или повреждён.'});}finally{await h?.close();}
}
export function reviewPdfDisposition(name:string){return `attachment; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())}`;}
