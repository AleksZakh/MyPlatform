import {getMethod,getRequestURL,getQuery,type H3Event} from 'h3';
import {requirePermission} from './access-control.service';
import {accessSubject} from './access-subject';
export type UptsAction='VIEW'|'CREATE'|'UPDATE'|'DELETE';
export type UptsRights=Record<UptsAction,boolean>;
// Request-local, subject-safe: recipient probes use a distinct event object.
const rights=new WeakMap<H3Event,Promise<UptsRights>>();
export async function hasUptsGrant(event:H3Event,key:string,action:UptsAction){
 try{await requirePermission(event,key,action,{auditDenial:false});return true;}
 catch(e:any){if(e.statusCode===403)return false;throw e;}
}
export function uptsObjectRights(event:H3Event){
 let found=rights.get(event);
 if(!found){found=(async()=>{
  const view=await hasUptsGrant(event,'upts.objects','VIEW');
  const actions=['CREATE','UPDATE','DELETE'] as const;
  const values=view&&accessSubject(event)===undefined?await Promise.all(actions.map(a=>hasUptsGrant(event,'upts.objects',a))):[false,false,false];
  return {VIEW:view,CREATE:values[0]!,UPDATE:values[1]!,DELETE:values[2]!};
 })();rights.set(event,found);}return found;
}
export function uptsRequestRule(path:string,method:string):{key:string;action:UptsAction}{
 if(!path.startsWith('/api/upts/')&&!path.startsWith('/api/work/'))return {key:'upts.objects',action:'VIEW'};
 if(/^\/api\/upts\/references(?:\/|$)/.test(path))return {key:'upts.objects',action:'VIEW'};
 const read=['GET','HEAD','OPTIONS'].includes(method);
 const key=path.startsWith('/api/upts/library')?'upts.library':/^\/api\/upts\/(reports|exports|export)(?:\/|$)/.test(path)?'upts.reports':path==='/api/upts/events'?'upts.event-journal':'upts.objects';
 if(read)return {key,action:'VIEW'};
 if(method==='DELETE'||/\/files\/[^/]+$/.test(path)&&method==='PATCH')return {key,action:'DELETE'};
 // POST is not always CREATE: assignments, review, read acknowledgements and team changes.
 const update=/\/(assign|review|read|archive|confirm|cancel|members|groups|invitations|comments)(?:\/|$)/.test(path);
 return {key,action:method==='POST'&&!update?'CREATE':'UPDATE'};
}
export async function requireUptsRequest(event:H3Event,action?:UptsAction){
 await requirePermission(event,'upts.objects','VIEW');
 if(accessSubject(event)!==undefined)return; // Read-only recipient checks on a share POST.
 const rule=action?{key:'upts.objects',action}:uptsRequestRule(getRequestURL(event).pathname,getMethod(event));
 if(rule.key!=='upts.objects'||rule.action!=='VIEW'){
  if(rule.key!=='upts.objects')await requirePermission(event,rule.key,'VIEW');
  await requirePermission(event,rule.key,rule.action);
 }
 if(getQuery(event).trash==='1')await requirePermission(event,'upts.trash','VIEW');
}
