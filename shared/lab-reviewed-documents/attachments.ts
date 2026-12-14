export const MAX_REVIEW_PDF_BYTES=10*1024*1024;
export const MAX_REVIEW_UPLOAD_BYTES=22*1024*1024;
export const MAX_REVIEW_FILES=10;
export type ReviewLink={url:string;label:string|null};
export type ReviewAttachment={id:number;kind:'PDF'|'LINK';originalName:string|null;sizeBytes:number|null;url:string|null;label:string|null;createdAt:string};
export function parseReviewLink(raw:unknown):ReviewLink{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Некорректная ссылка.');
  const r=raw as Record<string,unknown>;
  if(Object.keys(r).some(k=>!['url','label'].includes(k))||typeof r.url!=='string'||r.url.length>2048||/[\u0000-\u0020\u007f]/.test(r.url.trim()))throw Error('Укажите корректную HTTP(S)-ссылку.');
  let u:URL;try{u=new URL(r.url.trim());}catch{throw Error('Укажите корректную HTTP(S)-ссылку.');}
  if(!['https:','http:'].includes(u.protocol)||!u.hostname||u.username||u.password)throw Error('Разрешены только HTTP(S)-ссылки без логина и пароля.');
  if(r.label!=null&&(typeof r.label!=='string'||r.label.length>250||/[\u0000-\u001f\u007f]/.test(r.label)))throw Error('Некорректное название ссылки.');
  return {url:u.href,label:typeof r.label==='string'?r.label.trim()||null:null};
}
