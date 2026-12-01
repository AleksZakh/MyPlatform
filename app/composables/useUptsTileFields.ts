import {ref,watch,onMounted,type Ref} from 'vue';
import {DEFAULT_TILE_FIELDS,normalizeTileFields,type TileField} from '~~/shared/utils/upts-tile-fields';
export function useUptsTileFields(userId:Ref<number|undefined>){
 const fields=ref<TileField[]>([...DEFAULT_TILE_FIELDS]),warning=ref('');let mounted=false;
 const key=()=>userId.value?'space:upts:tile-fields:v3:'+userId.value:null;
 function load(){fields.value=[...DEFAULT_TILE_FIELDS];warning.value='';const k=key();if(!mounted||!k)return;try{const stored=localStorage.getItem(k);if(stored)fields.value=normalizeTileFields(JSON.parse(stored));else {const v2=localStorage.getItem(k.replace(':v3:',':v2:'));if(v2){const old=normalizeTileFields(JSON.parse(v2));fields.value=old.length?normalizeTileFields([...old,'upcoming']):[];return;}const legacy=localStorage.getItem(k.replace(':v3:',':v1:'));if(legacy){const old=normalizeTileFields(JSON.parse(legacy));fields.value=old.length?normalizeTileFields(['cadastral','status','period',...old,'progress','created','owner','count','upcoming']):[];}}}catch{warning.value='Не удалось прочитать настройки плиток.';}}
 function save(value:TileField[]){fields.value=normalizeTileFields(value);warning.value='';const k=key();if(!k)return;try{localStorage.setItem(k,JSON.stringify(fields.value));}catch{warning.value='Настройки действуют до закрытия страницы: браузер запретил сохранение.';}}
 onMounted(()=>{mounted=true;load();});watch(userId,load);
 return {fields,save,warning};
}
