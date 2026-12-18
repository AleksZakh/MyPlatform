import { createHash, randomUUID } from 'node:crypto'
import { link, lstat, mkdir, open, realpath, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { createError, getHeader, readBody, readMultipartFormData, type H3Event } from 'h3'
import type { Prisma } from '@prisma/client'
import { rootInfo, keyForHash, matchesPreviewSignature, verifyStoredPdf } from './file-storage.mjs'
import { registryId, RegistryInputError } from './registry-input'

type Upload={data:Buffer;name:string;hash:string}
const limit=10*1024*1024
function bad():never{throw new RegistryInputError('Проверьте формат PDF и выбранные свидетельства.')}
function unavailable():never{throw createError({statusCode:503,message:'Не удалось сохранить PDF в закрытом хранилище ОИТО. Запись не добавлена.'})}
export async function readServiceInput(event:H3Event){
  const multipart=/^multipart\/form-data\s*;/i.test(getHeader(event,'content-type')||'')
  let raw:unknown, file:Upload|undefined
  if(multipart){
    const bytes=Number(getHeader(event,'content-length'))
    if(getHeader(event,'x-oito-document')!=='1'||!Number.isSafeInteger(bytes)||bytes<1)bad()
    if(bytes>limit+128*1024)throw createError({statusCode:413,message:'Размер PDF превышает 10 МБ.'})
    const parts=await readMultipartFormData(event)
    const p=parts?.find(x=>x.name==='certificate'),json=parts?.find(x=>x.name==='payload')
    if(parts?.length!==2||!p?.filename||!json||json.filename||json.data.length>128*1024)bad()
    if(!/\.pdf$/i.test(p.filename)||/[\\/\x00-\x1f\x7f]/.test(p.filename)||p.filename.length>240||
      p.data.length>limit||!matchesPreviewSignature('pdf',p.data)||!p.data.subarray(-1024).includes('%%EOF'))bad()
    file={data:p.data,name:p.filename,hash:createHash('sha256').update(p.data).digest('hex')}
    try{raw=JSON.parse(json.data.toString())}catch{bad()}
  }else raw=await readBody(event)
  // v0.6f.4 clients send the record alone. Corrections from those clients retain links.
  if(!multipart&&(!raw||typeof raw!=='object'||!('record' in raw)))return {record:raw,ids:undefined,file}
  if(!raw||typeof raw!=='object'||!('record' in raw)||!('certificates' in raw)||Object.keys(raw).length!==2)bad()
  if(!Array.isArray(raw.certificates)||raw.certificates.length>100)bad()
  const ids=raw.certificates.map(registryId)
  if(new Set(ids).size!==ids.length)bad()
  return {record:raw.record,ids,file}
}

async function ensureFolder(parent:string,segment:string){
  const dir=join(parent,segment)
  try{await mkdir(dir,{mode:0o750})}catch(e:any){if(e.code!=='EEXIST')throw e}
  const st=await lstat(dir)
  if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o027)!==0||await realpath(dir)!==dir)unavailable()
  return dir
}
async function store(tx:Prisma.TransactionClient,file:Upload,assetId:number,recordId:number){
  const sha256=file.hash,relativeKey=keyForHash(sha256)
  let blob=await tx.ointoFileBlob.findUnique({where:{sha256}})
  try{
    if(!blob){
      const root=await rootInfo()
      if(!root)unavailable()
      let dir=root
      for(const part of ['quarantine','unscanned',sha256.slice(0,2),sha256.slice(2,4)])dir=await ensureFolder(dir,part)
      const tmp=join(dir,'.'+randomUUID()+'.tmp')
      const fd=await open(tmp,'wx',0o640)
      try{
        try{await fd.writeFile(file.data);await fd.sync()}finally{await fd.close()}
        // Only publish complete immutable bytes. Never replace another uploader's file.
        try{await link(tmp,join(dir,sha256))}catch(e:any){if(e.code!=='EEXIST')throw e}
      }finally{await unlink(tmp)}
    }
    const meta=blob??{sha256,relativeKey,bytes:BigInt(file.data.length),extension:'pdf',scanStatus:'NOT_SCANNED',scannedAt:null,scanEngine:null,scanEvidenceSha256:null}
    if(meta.extension!=='pdf'||meta.bytes!==BigInt(file.data.length))unavailable()
    await verifyStoredPdf(meta,file.data)
  }catch{unavailable()}
  if(!blob)blob=await tx.ointoFileBlob.create({data:{sha256,relativeKey,extension:'pdf',bytes:BigInt(file.data.length),verifiedAt:new Date(),scanStatus:'NOT_SCANNED'}})
  const old=await tx.ointoAssetAttachment.findFirst({where:{assetId,kind:'CERTIFICATE',blobSha256:sha256},select:{id:true}})
  if(old)return old.id
  const created=await tx.ointoAssetAttachment.create({data:{assetId,kind:'CERTIFICATE',originalName:file.name,blobSha256:sha256,
    legacyFileId:String(recordId),sourceCell:'SPACE_METROLOGY_PDF'}})
  return created.id
}
export async function saveDocuments(tx:Prisma.TransactionClient,assetId:number,recordId:number,previousId:number|null,ids:number[]|undefined,file?:Upload){
  const selected=ids??(previousId?(await tx.ointoMaintenanceDocument.findMany({where:{recordId:previousId,assetId}})).map(x=>x.attachmentId):[])
  if(selected.length&&await tx.ointoAssetAttachment.count({where:{id:{in:selected},assetId,kind:'CERTIFICATE'}})!==selected.length)bad()
  const unique=new Set(selected)
  if(file)unique.add(await store(tx,file,assetId,recordId))
  const attached=[...unique]
  if(attached.length)await tx.ointoMaintenanceDocument.createMany({data:attached.map(attachmentId=>({assetId,recordId,attachmentId}))})
  return attached
}
