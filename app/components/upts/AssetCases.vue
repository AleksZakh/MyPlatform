<script setup lang="ts">
import {ref,onMounted,onBeforeUnmount,watch} from 'vue';
import Modal from '../work/Modal.vue';
import ObjectPagination from './ObjectPagination.vue';
const props=defineProps<{linkId:number}>();
const emit=defineEmits<{close:[];open:[id:number]}>();
const data=ref<{object:{name:string;cadastralNumber:string|null};items:{id:number;number:string;name:string;roles:string[]}[];total:number;page:number;pageSize:number}|null>(null);
const page=ref(1),pageSize=ref(15),busy=ref(false),error=ref('');let sequence=0,controller:AbortController|undefined;
const roles:Record<string,string>={SOURCE:'Исходный участок',RESULT:'Образованный объект',OKS:'ОКС',ON_SOURCE:'ОКС на исходном участке'};
async function load(){const n=++sequence;controller?.abort();const c=new AbortController();controller=c;busy.value=true;error.value='';try{const r=await $fetch<NonNullable<typeof data.value>>(`/api/upts/assets/${props.linkId}/cases`,{query:{page:page.value,pageSize:pageSize.value},signal:c.signal});if(n===sequence){data.value=r;if(page.value!==r.page)page.value=r.page;}}catch(e:any){if(n===sequence&&!c.signal.aborted)error.value=e.data?.message||'Не удалось загрузить связанные карточки.';}finally{if(n===sequence)busy.value=false;}}
watch(page,load);watch(pageSize,()=>{if(page.value===1)void load();else page.value=1;});onMounted(load);onBeforeUnmount(()=>{sequence++;controller?.abort();});
</script>
<template>
 <Modal title="Связанные карточки УПТС" :subtitle="data?.object.cadastralNumber || data?.object.name" wide grey-header @close="emit('close')">
  <p class="work-muted">Один участок может участвовать в нескольких карточках: например, образование, аренда и регистрация права. Здесь показаны связи, сохранённые при импорте.</p>
  <p v-if="error" role="alert" class="work-error">{{ error }} <button @click="load">Повторить</button></p>
  <p v-if="busy" role="status">Загрузка карточек…</p>
  <template v-else-if="data">
   <ObjectPagination :model-value="page" v-model:page-size="pageSize" :total="data.total" compact @update:model-value="page=$event" />
   <div class="work-table-wrap"><table><thead><tr><th>Карточка</th><th>Название</th><th>Роль недвижимости</th></tr></thead><tbody>
    <tr v-for="item in data.items" :key="item.id"><td><button class="upts-link" @click="emit('open',item.id)">{{ item.number }}</button></td><td>{{ item.name }}</td><td>{{ item.roles.map(r=>roles[r]||r).join(', ') }}</td></tr>
   </tbody></table></div>
   <p v-if="!data.items.length" class="work-muted">Связанных активных карточек нет.</p>
  </template>
 </Modal>
</template>
