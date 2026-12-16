import ExcelJS from 'exceljs';
import {createError} from 'h3';
import type {Prisma,PrismaClient} from '@prisma/client';
import {availableRegistryColumns,displayRegistryMixture,formatRegistryCreatedAt,type RegistryColumnKey,type RegistryRow} from '~~/shared/lab-reviewed-documents/registry';
import {reportGroups,reportDate,type ReviewReport,type ReportGroupKey} from '~~/shared/lab-reviewed-documents/reporting';
import {registrySelect,registryRow} from '~~/server/services/lab/reviewed-documents/registry';
import {REVIEWED_DOCUMENT_STATUSES} from '~~/shared/lab-reviewed-documents/catalog';
export const MAX_EXPORT_ROWS=2000;
const fail=(message:string):never=>{throw createError({statusCode:422,message,data:{message}})};
function sheet(wb:ExcelJS.Workbook,name:string,headers:string[],widths:number[]){
 const s=wb.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]});
 s.columns=headers.map((header,i)=>({header,width:widths[i]||22}));
 s.getRow(1).height=32;s.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};s.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF38556C'}};
 s.getRow(1).alignment={vertical:'middle',wrapText:true};s.autoFilter={from:{row:1,column:1},to:{row:1,column:headers.length}};
 return s;
}
function rowWriter(s:ExcelJS.Worksheet){let chars=0;return (values:(string|number)[])=>{for(const v of values)if(typeof v==='string'){if(v.length>32767)fail('Одно из полей превышает допустимый размер ячейки Excel. Уточните фильтры или данные.');chars+=v.length;if(chars>8_000_000)fail('Слишком большой объём текста. Сузьте период или фильтры.');}const row=s.addRow(values);row.alignment={vertical:'top',wrapText:true};};}
export function exportCell(r:RegistryRow,key:RegistryColumnKey):string|number{
 switch(key){case 'id':return r.id;case 'basis':return r.contractObject?.contract.number||r.guaranteeLetterNumber||'—';case 'object':return r.object.name;case 'incomingDate':return reportDate(r.incomingDate);case 'incomingNumber':return r.incomingNumber;case 'reviewers':return r.pendingReviewer?.name||r.reviewers.map(x=>x.user.fullName||x.user.login||'—').join(', ');case 'supplier':return r.supplier?.name||'—';case 'contractor':return r.contractor.name;case 'layer':return r.constructionLayer?.name||r.constructionLayerText||'—';case 'mixture':return displayRegistryMixture(r.documentType.code,r.mixtureDescription);case 'code':return `${r.sequenceNumber} ${r.documentType.code}`;case 'composition':return r.compositionNumber||'—';case 'materials':return r.materials?.map(m=>`${m.position}. ${m.material?.name||'—'}`).join('\n')||'—';case 'manufacturers':return r.materials?.map(m=>`${m.position}. ${m.manufacturer?.name||'—'}`).join('\n')||'—';case 'status':return REVIEWED_DOCUMENT_STATUSES.find(s=>s.key===r.status)?.label||r.status;case 'note':return r.note||'—';case 'attachments':return r._count?.attachments||0;case 'author':return r.createdBy?.fullName||r.createdBy?.login||'—';case 'createdAt':return formatRegistryCreatedAt(r.createdAt?String(r.createdAt):undefined);}
}
export async function registryWorkbook(db:PrismaClient,where:Prisma.LabReviewedDocumentWhereInput,orderBy:Prisma.LabReviewedDocumentOrderByWithRelationInput[],adminView:boolean){
 // Restrict maximum payload on the small shared DB/server; do not return a silent partial export.
 const count=await db.labReviewedDocument.count({where});if(count>MAX_EXPORT_ROWS)fail(`В выборке более ${MAX_EXPORT_ROWS} записей. Сузьте фильтры или период.`);
 const componentCount=await db.labReviewedDocumentMaterial.count({where:{document:where}});if(componentCount>20000)fail('В выборке более 20000 компонентов. Сузьте фильтры.');
 const raw=await db.labReviewedDocument.findMany({where,orderBy,take:MAX_EXPORT_ROWS+1,select:registrySelect(true,adminView)});
 if(raw.length>MAX_EXPORT_ROWS)fail(`В выборке более ${MAX_EXPORT_ROWS} записей. Сузьте фильтры.`);
 const rows=raw.map(r=>registryRow(r)) as unknown as RegistryRow[];
 if(rows.reduce((n,r)=>n+(r.materials?.length||0),0)>20000)fail('В выборке более 20000 компонентов. Сузьте фильтры.');
 const wb=new ExcelJS.Workbook();wb.creator='Space';const cols=availableRegistryColumns(true,adminView);
 const s=sheet(wb,'Реестр',cols.map(c=>c.label),cols.map(c=>Math.min(60,Math.max(12,Math.round(c.width/7)))));const add=rowWriter(s);
 for(const r of rows)add(cols.map(c=>exportCell(r,c.key)));
 // The numbered cells above preserve pairing; a separate normalized sheet is useful for analysis.
 const ms=sheet(wb,'Компоненты',['ID документа','Позиция','Материал','Производитель'],[16,13,55,55]);const addMaterial=rowWriter(ms);
 for(const r of rows)for(const m of r.materials||[])addMaterial([r.id,m.position,m.material?.name||'—',m.manufacturer?.name||'—']);
 return Buffer.from(await wb.xlsx.writeBuffer());
}
export async function statisticsWorkbook(report:ReviewReport){
 const wb=new ExcelJS.Workbook();wb.creator='Space';
 const s=sheet(wb,'Сводка',['Показатель','Значение'],[46,36]);const add=rowWriter(s);
 add(['Дата входящего письма: с',reportDate(report.period.dateFrom)]);add(['Дата входящего письма: по',reportDate(report.period.dateTo)]);add(['Документов',report.totals.documents]);add(['Рекомендовано',report.totals.recommended]);add(['Не рекомендовано',report.totals.notRecommended]);add(['Архивные записи','Не учитываются']);
 for(const key of Object.keys(reportGroups) as ReportGroupKey[]){const components=key==='materials'||key==='manufacturers';const tab=sheet(wb,reportGroups[key],['Наименование','Документов','Рекомендовано','Не рекомендовано',...(components?['Строк состава']:[])],[60,18,20,22,18]);const write=rowWriter(tab);for(const r of report.groups[key])write([r.name,r.documents,r.recommended,r.notRecommended,...(components?[r.components]:[])]);}
 return Buffer.from(await wb.xlsx.writeBuffer());
}
