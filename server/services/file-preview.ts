import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,rm,mkdir} from 'node:fs/promises';
import type {FileHandle} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createError,sendStream,setHeader,type H3Event} from 'h3';
import {previewExtension,previewImages,previewOffice} from '../../shared/utils/file-preview';
import {contentDisposition} from '../../shared/utils/chat-share';
const run=promisify(execFile);let converting=false;
/** Receives an already authorized, safely opened file handle; no client-supplied filesystem path. */
export async function sendFilePreview(event:H3Event,handle:FileHandle,name:string,size:number){
 const ext=previewExtension(name),office=previewOffice.has(ext),mime=previewImages[ext]||(ext==='pdf'?'application/pdf':'');
 if((!mime&&!office)||size>(office?25:100)*1024*1024){await handle.close();throw createError({statusCode:415,message:'Предпросмотр недоступен для этого формата или размера. Скачайте файл.'});}
 setHeader(event,'Cache-Control','private, no-store');setHeader(event,'X-Content-Type-Options','nosniff');setHeader(event,'Content-Security-Policy',"sandbox; default-src 'none'");
 if(!office){setHeader(event,'Content-Type',mime);setHeader(event,'Content-Length',size);setHeader(event,'Content-Disposition',contentDisposition(name).replace(/^attachment;/,'inline;'));return sendStream(event,handle.createReadStream());}
 if(converting){await handle.close();throw createError({statusCode:429,message:'Готовится другой документ. Повторите просмотр немного позже.'});}
 converting=true;let dir='';
 try{
  dir=await mkdtemp(path.join(tmpdir(),'space-preview-'));const profile=path.join(dir,'profile'),out=path.join(dir,'out');await mkdir(path.join(profile,'user'),{recursive:true});await mkdir(out);
  await writeFile(path.join(profile,'user','registrymodifications.xcu'),'<?xml version="1.0"?><oor:items xmlns:oor="http://openoffice.org/2001/registry"><item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item><item oor:path="/org.openoffice.Office.Common/Security"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item></oor:items>');
  const source=path.join(dir,'document.'+ext);await writeFile(source,await handle.readFile());
  await run('libreoffice',['-env:UserInstallation='+pathToFileURL(profile).href,'--headless','--nologo','--nodefault','--norestore','--convert-to','pdf','--outdir',out,source],{timeout:60000,maxBuffer:1024*1024});
  const pdf=await readFile(path.join(out,'document.pdf'));if(pdf.subarray(0,5).toString()!=='%PDF-')throw Error('No PDF');
  setHeader(event,'Content-Type','application/pdf');setHeader(event,'Content-Disposition','inline; filename="preview.pdf"');setHeader(event,'Content-Length',pdf.length);return pdf;
 }catch{throw createError({statusCode:422,message:'Не удалось подготовить просмотр. Проверьте LibreOffice на сервере или скачайте оригинал.'});}
 finally{await handle.close().catch(()=>{});if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{});converting=false;}
}
