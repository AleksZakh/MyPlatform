import type { Prisma } from '@prisma/client';
import { aggregateAnswers, MIN_REPORT, type Answers, type Comments, type SurveyReport } from '../../shared/utils/space-surveys';
import { draftOf, surveyPhase, PUBLICATION_KEY } from './space-surveys';

export const RESULTS_EMAIL='REPORT_RESULT';
export const RESULTS_CHAT='CHAT_RESULT';
export const CHAT_KINDS=['CHAT_INVITE',RESULTS_CHAT];

// The persisted opt-in is server-controlled metadata, not a user-editable draft field.
export function resultsOptIn(row:{definition:Prisma.JsonValue}):boolean {
 const d=row.definition;
 return !!d&&typeof d==='object'&&!Array.isArray(d)&&d[PUBLICATION_KEY]===true;
}
export function resultsPublished(row:{definition:Prisma.JsonValue;state:string;startAt:Date|null;endAt:Date|null},now=new Date()):boolean {
 return ['PUBLISHED','CLOSED'].includes(row.state)&&surveyPhase(row,now)==='CLOSED'&&resultsOptIn(row);
}
export async function resultsReady(tx:Prisma.TransactionClient,row:Parameters<typeof resultsPublished>[0]&{id:number},now=new Date()):Promise<boolean>{
 return resultsPublished(row,now)&&await tx.spaceSurveyResponse.count({where:{surveyId:row.id}})>=MIN_REPORT;
}
export async function aggregateSurvey(tx:Prisma.TransactionClient,row:Parameters<typeof draftOf>[0]&{id:number;state:string;audienceCount:number},publicView=false):Promise<SurveyReport>{
 const closed=surveyPhase(row)==='CLOSED';
 const completed=await tx.spaceSurveyResponse.count({where:{surveyId:row.id}});
 const detailsAvailable=closed&&completed>=MIN_REPORT;
 const rows=detailsAvailable?await tx.spaceSurveyResponse.findMany({where:{surveyId:row.id},select:{answers:true,comments:true},take:5000}):[];
 const answers=rows.map(r=>r.answers as Answers),comments=rows.map(r=>(r.comments??{}) as Comments);
 const definition=draftOf(row);
 const questions=detailsAvailable?aggregateAnswers(definition.questions,answers,publicView?answers.map(()=>({} as Comments)):comments):[];
 const safeOptions=(q:typeof questions[number])=>{
  const source=definition.questions.find(item=>item.id===q.id);
  if(q.suppressed||!source||q.type==='text')return [];
  return q.options.filter(o=>['single','multi'].includes(source.type)?source.options.includes(o.label):/^[1-5]$/.test(o.label)).map(o=>({label:o.label,count:o.count}));
 };
 return {audienceCount:row.audienceCount,completed,coverage:row.audienceCount?Math.round(1000*completed/row.audienceCount)/10:0,answerCount:detailsAvailable?answers.reduce((sum,r)=>sum+Object.keys(r).length,0):null,closed,detailsAvailable,questions:publicView?questions.map(q=>({id:q.id,title:q.title,type:q.type,answered:q.suppressed?0:q.answered,suppressed:q.suppressed,average:q.suppressed?null:q.average,options:safeOptions(q),texts:[],textCount:0,comments:[],commentCount:0,commentsSuppressed:false})):questions};
}
