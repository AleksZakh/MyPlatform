
import type {Prisma} from '@prisma/client';
export const auditModules:Record<string,Prisma.AuditLogWhereInput>={
 upts:{OR:[{resourceKey:{startsWith:'upts.'}},{entityType:{startsWith:'Upts'}},{note:{startsWith:'УПТС:'}}]},
 diagnostic:{OR:[{resourceKey:{startsWith:'diagnostic.'}},{entityType:{startsWith:'Diagnostic'}}]},
 rrd:{OR:[{resourceKey:'lab.reviewed-documents'},{resourceKey:{startsWith:'lab.reviewed-documents.'}}]},
 lab:{OR:[{resourceKey:{startsWith:'lab.'}},{entityType:{in:['SamplingTest','ReceiptMaterial','TestProtocol','TestObject','TestLocation','Manufacturer','Material']}}]},
 library:{OR:[{resourceKey:{startsWith:'library.'}},{entityType:{startsWith:'Library'}}]},
 projects:{OR:[{resourceKey:{startsWith:'projects.'}},{entityType:{startsWith:'Work'}}]},
 chat:{OR:[{resourceKey:{startsWith:'chat.'}},{entityType:{startsWith:'Chat'}}]}
};
