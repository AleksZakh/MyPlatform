export function pageWindow(total:number,page:number,size:number){
 const count=Math.max(0,Math.trunc(total)||0);
 const pageSize=[15,24,48,96].includes(size)?size:48;
 const pages=Math.max(1,Math.ceil(count/pageSize));
 const current=Math.max(1,Math.min(pages,Math.trunc(page)||1));
 const start=(current-1)*pageSize;
 return {page:current,pageSize,pages,start,end:Math.min(start+pageSize,count),total:count};
}
export type ObjectOption={id:number;number:string;name:string;objectDetails?:{sourceCadastralNumber?:string;road?:string}};
export const objectOptionLabel=(item:ObjectOption)=>[item.number,item.name,item.objectDetails?.sourceCadastralNumber].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ');
/** Bound rendered choices, not the search scope. All objects remain searchable. */
export function objectChoices(items:ObjectOption[],query:string,limit=40){
 const q=query.trim().toLocaleLowerCase('ru');
 const rows:ObjectOption[]=[];let total=0;
 for(const item of items){
  if(q&&![item.number,item.name,item.objectDetails?.sourceCadastralNumber,item.objectDetails?.road].some(v=>v?.toLocaleLowerCase('ru').includes(q)))continue;
  total++;if(rows.length<limit)rows.push(item);
 }
 return {rows,total};
}
