import {ref,computed,watch,onMounted,onBeforeUnmount,type Ref} from 'vue';
type Notice={id:string;taskId:number;contractId:number|null};
export function useUptsAssignments(userId:Ref<number|undefined>){
 const notices=ref<Notice[]>([]);let alive=true,seq=0,timer:ReturnType<typeof setInterval>|undefined;
 const taskIds=computed(()=>new Set(notices.value.map(n=>n.taskId))),contractIds=computed(()=>new Set(notices.value.map(n=>n.contractId)));
 async function refresh(){const id=userId.value,n=++seq;if(!id){notices.value=[];return;}try{const rows=await $fetch<Notice[]>('/api/upts/assignments');if(alive&&seq===n&&id===userId.value)notices.value=rows;}catch{/* Preserve unread marks on transient failure. */}}
 async function read(taskId:number){const ids=notices.value.filter(n=>n.taskId===taskId).map(n=>n.id);if(!ids.length)return;try{for(let i=0;i<ids.length;i+=500)await $fetch('/api/upts/assignments/read',{method:'POST',headers:{'x-space-work':'1'},body:{taskId,ids:ids.slice(i,i+500)}});if(alive)notices.value=notices.value.filter(n=>!ids.includes(n.id));}catch{/* Keep the mark until the server confirms it. */}}
 watch(userId,()=>{notices.value=[];void refresh();},{immediate:true});
 function focus(){if(document.visibilityState==='visible')void refresh();}
 onMounted(()=>{timer=setInterval(focus,30000);document.addEventListener('visibilitychange',focus);});
 onBeforeUnmount(()=>{alive=false;seq++;clearInterval(timer);document.removeEventListener('visibilitychange',focus);});
 return {taskIds,contractIds,read,refresh};
}
