export const previewImages:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',bmp:'image/bmp'};
export const previewOffice=new Set(['doc','docx','odt','xls','xlsx','ods','ppt','pptx','odp']);
export function previewExtension(name:string){return name.split('.').pop()?.toLowerCase()||'';}
export function previewKind(name:string):'image'|'pdf'|'unsupported'{const ext=previewExtension(name);return previewImages[ext]?'image':ext==='pdf'||previewOffice.has(ext)?'pdf':'unsupported';}
export function previewUrl(url:string){return url+(url.includes('?')?'&':'?')+'preview=1';}
