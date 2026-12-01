import {createError, type H3Event} from 'h3';
// Internal read-only permission probe. Never populated from headers, cookies or request bodies.
const subjects=new WeakMap<H3Event,number>();
export function accessSubject(event:H3Event){return subjects.get(event);}
export async function withAccessSubject<T>(event:H3Event,userId:number,read:(probe:H3Event)=>Promise<T>):Promise<T>{
 if(!Number.isSafeInteger(userId)||userId<=0)throw createError({statusCode:400});
 const probe=Object.create(event) as H3Event;
 Object.defineProperty(probe,'context',{value:{...event.context,usageActor:undefined,usageDeniedResource:undefined,spaceGroupLookups:new Map()},writable:true});
 subjects.set(probe,userId);
 try{return await read(probe);}finally{subjects.delete(probe);}
}
