import {withAccessSubject} from '../access-subject';
import { createError, type H3Event } from 'h3';
import { prisma } from '../../utils/prisma';
import { getAccessActor, requirePermission } from '../access-control.service';
import { contractAccess } from '../diagnostic/access';
import { structureAccess } from '../diagnostic/structure-access';
import { uptsActor } from '../upts-access';
import { objectAccess } from '../upts-workflow';
import { workActor } from '../work/access';
import { visibleTask, visibleProject } from '../work/service';
import { libraryReader } from '../library/access';
import { readVideo } from '../library-video/core';
import { attachmentUrl, type ShareTarget } from '../../../shared/utils/chat-share';
import { checkedStoragePath, normalizeStoragePath } from '../storage/paths';
import path from 'node:path';
function missing(): never { throw createError({ statusCode: 404, message: 'Объект удалён, не найден или недоступен.' }); }
const diagnostic = '/departments/diagnostic';
const upts = '/departments/upts';
const lab = '/departments/lab';
export async function sharedLabFile(event: H3Event, t: ShareTarget) {
  await requirePermission(event, 'lab.sampling-tests', 'VIEW');
  const id = Number(t.id); let raw: string | null | undefined, name: string | undefined;
  if (t.kind === 'lab-attachment') {
    const row = await prisma.fileAttachment.findFirst({ where: { id, samplingTest: { deletedAt: null } }, select: { path: true, name: true } });
    raw = row?.path; name = row?.name;
  } else if (['lab-sampling-file','lab-quality-file','lab-protocol-file'].includes(t.kind)) {
    const row = await prisma.samplingTest.findFirst({ where: { id, deletedAt: null }, select: { samplingDocumentPath: true, receiptMaterial: { select: { qualityDocumentPath: true, deletedAt: true } }, testProtocol: { select: { protocolDocumentPath: true, deletedAt: true } } } });
    if (t.kind === 'lab-sampling-file') raw = row?.samplingDocumentPath;
    else if (t.kind === 'lab-quality-file' && row?.receiptMaterial && !row.receiptMaterial.deletedAt) raw = row.receiptMaterial.qualityDocumentPath;
    else if (t.kind === 'lab-protocol-file' && row?.testProtocol && !row.testProtocol.deletedAt) raw = row.testProtocol.protocolDocumentPath;
  }
  if (!raw) missing();
  // Resolve paths only from current DB record; never accept a path supplied by the client.
  try {
    const rel = normalizeStoragePath(raw.startsWith('/files/') ? raw.slice(7) : raw);
    if (!rel.startsWith('lab/')) missing();
    return { file: await checkedStoragePath(rel), name: name || path.basename(rel) };
  } catch { return missing(); }
}
export async function accessibleChatAttachment(id: string, viewerId: number) {
  const f = await prisma.chatAttachment.findFirst({ where: { id, message: { deletedAt: null, conversation: { members: { some: { userId: viewerId, user: { status: 'ACTIVE' } } } } } }, select: { id: true, message: { select: { body: true } } } });
  if (!f || !f.message.body.split('\n').includes(attachmentUrl(id))) missing();
  return f;
}
/** Run for the sender when creating a message AND for the viewer when opening it. */
export async function resolveShareTarget(event: H3Event, t: ShareTarget): Promise<string> {
  const id = Number(t.id);
  switch (t.kind) {
    case 'chat-attachment': {
      const { user } = await getAccessActor(event);
      await accessibleChatAttachment(t.id, user.id);
      return attachmentUrl(t.id);
    }
    case 'odis-contract': {
      await contractAccess(event, 'VIEW');
      if (!await prisma.diagnosticContract.findFirst({ where: { id, deletedAt: null }, select: { id: true } })) missing();
      return `${diagnostic}?shareContract=${id}`;
    }
    case 'odis-contract-work': {
      await contractAccess(event, 'VIEW');
      const w = await prisma.diagnosticContractWork.findFirst({ where: { id, deletedAt: null, contract: { deletedAt: null } }, select: { contractId: true } });
      if (!w) missing();
      return `${diagnostic}?shareContract=${w.contractId}&shareContractWork=${id}`;
    }
    case 'odis-structure-work': {
      await contractAccess(event, 'VIEW');
      const w = await prisma.diagnosticStructureWork.findFirst({ where: { id, deletedAt: null, contractStructure: { deletedAt: null, contract: { deletedAt: null }, structure: { deletedAt: null } } }, select: { contractStructure: { select: { id: true, contractId: true } } } });
      if (!w) missing();
      return `${diagnostic}?shareContract=${w.contractStructure.contractId}&shareStructureLink=${w.contractStructure.id}&shareStructureWork=${id}`;
    }
    case 'odis-structure': {
      await structureAccess(event);
      if (!await prisma.diagnosticStructure.findFirst({ where: { id, deletedAt: null }, select: { id: true } })) missing();
      return `${diagnostic}?module=structures&shareStructure=${id}`;
    }
    case 'odis-trip': {
      await contractAccess(event, 'VIEW');
      if (!await prisma.diagnosticTrip.findFirst({ where: { id, deletedAt: null }, select: { id: true } })) missing();
      return `${diagnostic}?module=trips&shareTrip=${id}`;
    }
    case 'upts-object': {
      await objectAccess(prisma, id, await uptsActor(event));
      return `${upts}?shareObject=${id}`;
    }
    case 'work-task': {
      const task = await visibleTask(prisma, id, await workActor(event));
      if (task.uptsContractId) {
        await objectAccess(prisma, task.uptsContractId, await uptsActor(event));
        return `${upts}?shareTask=${id}`;
      }
      return `/projects?shareTask=${id}`;
    }
    case 'work-project': {
      const p = await visibleProject(prisma, id, await workActor(event));
      // The general project workspace uses its own ACL and the projectId route.
      return `/projects?projectId=${p.id}`;
    }
    case 'project-file': {
      const actor = await workActor(event);
      const f = await prisma.workProjectFile.findFirst({ where: { id: t.id, deletedAt: null, scope: 'SHARED' }, select: { projectId: true, contractId: true } });
      if (!f) missing();
      await visibleProject(prisma, f.projectId, actor);
      if (f.contractId) await objectAccess(prisma, f.contractId, await uptsActor(event));
      return `/api/work/projects/${f.projectId}/files/${t.id}`;
    }
    case 'lab-record': {
      await requirePermission(event, 'lab.sampling-tests', 'VIEW');
      if (!await prisma.samplingTest.findFirst({ where: { id, deletedAt: null }, select: { id: true } })) missing();
      return `${lab}?storageRecordId=${id}`;
    }
    case 'lab-sampling-file': case 'lab-quality-file': case 'lab-protocol-file': case 'lab-attachment': {
      await sharedLabFile(event, t);
      return `/api/chat/shared-lab-file?kind=${t.kind}&id=${t.id}`;
    }
    case 'library-pdf': {
      await libraryReader(event);
      const asset = await prisma.libraryAsset.findFirst({ where: { id: t.id, kind: 'pdf', pdfBooks: { some: { deletedAt: null } } }, select: { id: true } });
      if (!asset) missing();
      return `/api/library/assets/${t.id}`;
    }
    case 'library-video': {
      const { video } = await readVideo(event, t.id);
      if (video.deletedAt || video.status !== 'READY') missing();
      return `/library/videos/${t.id}`;
    }
  }
}

export async function requireShareRecipient(event:H3Event,target:ShareTarget,recipientId:number){
 try{
  if(!await prisma.user.findFirst({where:{id:recipientId,status:'ACTIVE',deletedAt:null},select:{id:true}}))throw createError({statusCode:403});
  await withAccessSubject(event,recipientId,probe=>resolveShareTarget(probe,target));
 }
 catch(error:any){
  if([401,403,404].includes(error?.statusCode))throw createError({statusCode:403,message:'У получателя нет доступа к этому ресурсу. Пересылка не выполнена.',data:{code:'RECIPIENT_ACCESS_DENIED'}});
  throw createError({statusCode:503,message:'Не удалось подтвердить права получателя. Повторите позже; сообщение не отправлено.',data:{code:'RECIPIENT_ACCESS_UNVERIFIED'}});
 }
}
export async function shareFileName(target:ShareTarget):Promise<string|null>{
 const id=target.id;
 if(target.kind==='project-file')return (await prisma.workProjectFile.findUnique({where:{id},select:{name:true}}))?.name??null;
 if(target.kind==='chat-attachment')return (await prisma.chatAttachment.findUnique({where:{id},select:{name:true}}))?.name??null;
 return null;
}
