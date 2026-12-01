import {ref,watch,onMounted,type Ref} from 'vue';
export function useUptsRegistryView(userId:Ref<number|undefined>){
 const mode=ref<'cards'|'table'>('cards');let mounted=false;
 const key=()=>userId.value?'space:upts:registry-view:v1:'+userId.value:null;
 function load(){mode.value='cards';const k=key();if(!mounted||!k)return;try{mode.value=localStorage.getItem(k)==='table'?'table':'cards';}catch{}}
 function set(value:'cards'|'table'){mode.value=value;const k=key();if(k)try{localStorage.setItem(k,value);}catch{}}
 watch(userId,load);onMounted(()=>{mounted=true;load();});return {mode,set};
}
