import {z} from 'zod';
import {UPTS_DOCUMENT_TYPES} from '../../shared/utils/upts-work-results';
const requirement=z.object({
 key:z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/).refine(k=>!['__proto__','prototype','constructor'].includes(k)),label:z.string().trim().min(1).max(250),
 field:z.enum(['resultText','kuvdEntries','textValues']).optional(),
 combination:z.enum(['ALL','ANY']).optional(),
 documents:z.array(z.enum(UPTS_DOCUMENT_TYPES)).max(30).optional(),documentDate:z.boolean().optional()
}).strict().refine(r=>!!r.field||r.documents!==undefined,'Выберите текстовое поле или документ.')
 .refine(r=>!r.documentDate||r.documents!==undefined,'Дата относится к документу.');
export const completionPolicySchema=z.object({
 version:z.literal(1),mode:z.enum(['ALL','ANY']),requirements:z.array(requirement).min(1).max(20),
 targetStatus:z.enum(['DONE','REVIEW']),reviewerId:z.number().int().positive().nullable(),reviewerName:z.string().max(250).optional()
}).strict().refine(p=>new Set(p.requirements.map(r=>r.key)).size===p.requirements.length,'Ключи условий должны различаться.')
 .refine(p=>p.requirements.filter(r=>r.field==='resultText').length<=1,'Основное текстовое поле можно указать один раз.')
 .refine(p=>p.targetStatus!=='REVIEW'||!!p.reviewerId,'Выберите проверяющего.');
