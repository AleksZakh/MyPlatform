<script setup lang="ts">
import ShareButton from '~/components/common/ShareButton.vue';
import { positiveShareId } from '~~/shared/utils/chat-share';
const shareRoute = useRoute();
import DiagnosticModuleTabs from '../DiagnosticModuleTabs.vue';
import ContractEditor from './ContractEditor.vue';
import { ref,onMounted } from 'vue';
import { useContractsPreview } from '~/composables/diagnostic/useContractsPreview';
import { contractStatuses,directionLabels,type ContractRecord as ContractPreview } from '~~/shared/types/diagnostic-contracts';
const {catalog,rights,loading,error,trash,load,message,contracts,savePreview,status,search,selectedId,selected,sortKey,descending,rows,counts,formatDate,money,sort,reset}=useContractsPreview();
const modules=['Договоры','Библиотека работ','Сооружения','Календарный план','Командировки','Планы и отчёты'];
const toast=useSpaceToast();
const editMode=ref(false);
const notice=ref('');
const pinnedStatus=ref<string|null>(null);
const startTabKey='space:diagnostic:contracts:start-tab:v1';
onMounted(()=>{
 try{
  const stored=localStorage.getItem(startTabKey);
  if(contractStatuses.some(t=>t.key===stored)){
   pinnedStatus.value=stored;
   status.value=stored as typeof status.value;
  }
 }catch{/* Storage may be unavailable; the workspace remains usable. */}
});
function pinStartTab(){
 try{
  if(pinnedStatus.value===status.value){
   localStorage.removeItem(startTabKey);pinnedStatus.value=null;
   toast.add({title:'Закрепление стартовой вкладки снято',color:'success'});
  }else{
   localStorage.setItem(startTabKey,status.value);pinnedStatus.value=status.value;
   toast.add({title:'Стартовая вкладка закреплена в этом браузере',color:'success'});
  }
 }catch{toast.add({title:'Не удалось сохранить настройку браузера',color:'error'});}
}

const editorOpen=ref(false),editing=ref<ContractPreview|null>(null);
onMounted(async()=>{const id=positiveShareId(shareRoute.query.shareContract);if(id===null)return;try{editing.value=await $fetch<ContractPreview>('/api/diagnostic/contracts/'+id);editMode.value=false;editorOpen.value=true;}catch(e){error.value=message(e);}});
function create(){editMode.value=true;editing.value=null;editorOpen.value=true;}
function saved(row:ContractPreview){savePreview(row);status.value=row.status;search.value='';editorOpen.value=false;toast.add({title:'Договор сохранён',color:'success'});void load();}
const columns:{key:keyof ContractPreview;label:string}[]=[{key:'direction',label:'Д/Р'},{key:'number',label:'Номер дог-ра'},{key:'date',label:'Дата закл. дог.'},{key:'counterparty',label:'Контрагент'},{key:'executor',label:'Исполнитель'},{key:'buildings',label:'Кол-во соор-ий'},{key:'finish',label:'Окончание работ'},{key:'amount',label:'Стоимость с НДС, ₽'}];
function moveTab(event:KeyboardEvent,index:number,step:number){const next=(index+step+3)%3;status.value=contractStatuses[next]!.key;const buttons=(event.currentTarget as HTMLElement).closest('[role=tablist]')?.querySelectorAll<HTMLButtonElement>('[role=tab]');buttons?.[next]?.focus();}
async function open(edit=false){if(!selected.value||trash.value||(edit&&!rights.value.UPDATE))return;try{editMode.value=edit;editing.value=await $fetch<ContractPreview>('/api/diagnostic/contracts/'+selected.value.id);editorOpen.value=true;}catch(e){error.value=message(e);}}
async function remove(){const row=selected.value;if(!row||!rights.value.DELETE)return;if(!window.confirm(trash.value?'Восстановить договор '+row.number+'?':'Переместить договор '+row.number+' в корзину?'))return;try{await $fetch('/api/diagnostic/contracts/'+row.id+(trash.value?'/restore':''),{method:trash.value?'POST':'DELETE',headers:{'x-space-diagnostic':'1'},body:{version:row.version}});await load();}catch(e){error.value=message(e);}}
</script>
<template>
 <section class="diagnostic-contracts">
  <DiagnosticModuleTabs active="contracts">
   <UDropdownMenu :items="[{label:'Сбросить поиск и сортировку',onSelect:reset}]"><button class="diagnostic-quick">Быстрые действия <Icon name="lucide:chevron-down" /></button></UDropdownMenu>
   <label class="diagnostic-search"><span class="sr-only">Поиск договоров</span><input v-model="search" type="search" placeholder="Поиск договоров"/><Icon name="lucide:search" aria-hidden="true"/></label>
  </DiagnosticModuleTabs>
  <div class="diagnostic-content">
   <p v-if="error" class="contract-error" role="alert">{{ error }} <button @click="load">Повторить</button></p><p v-if="trash">Корзина договоров</p>
   <p v-if="notice" class="diagnostic-notice" role="status">{{ notice }} <button aria-label="Закрыть сообщение" @click="notice=''">×</button></p>
   <div class="diagnostic-register">
    <div class="diagnostic-register-main">
     <div v-if="!trash" class="diagnostic-status-tabs" role="tablist" aria-label="Статус договоров">
      <div v-for="(tab,i) in contractStatuses" :key="tab.key" class="diagnostic-status-tab" :class="{'is-active':status===tab.key}" role="presentation">
       <button :id="`contract-tab-${tab.key}`" type="button" role="tab" :aria-selected="status===tab.key" aria-controls="contract-panel" :tabindex="status===tab.key?0:-1" @click="status=tab.key" @keydown.right.prevent="moveTab($event,i,1)" @keydown.left.prevent="moveTab($event,i,-1)">{{ tab.label }} <small>{{ counts[tab.key] }}</small></button>
       <button v-show="status===tab.key" type="button" class="diagnostic-tab-pin" :class="{'is-pinned':pinnedStatus===tab.key}" :aria-pressed="pinnedStatus===tab.key" :aria-label="pinnedStatus===tab.key?'Открепить стартовую вкладку':'Открывать эту вкладку при входе'" :title="pinnedStatus===tab.key?'Открепить стартовую вкладку':'Открывать эту вкладку при входе'" @click="pinStartTab"><svg class="iconify odis-local-pin" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><g transform="rotate(45 12 12)"><path d="M8 2h8v2l-1 1v5l3 3v2h-5l-.6 6.5-.4 1-.4-1L11 15H6v-2l3-3V5L8 4z"/></g></svg></button>
      </div>
     </div>
     <div id="contract-panel" role="tabpanel" :aria-labelledby="`contract-tab-${status}`" class="diagnostic-table-scroll" :aria-busy="loading" tabindex="0">
      <table class="space-data-table"><caption class="sr-only">Договоры — {{ contractStatuses.find(t=>t.key===status)?.label }}</caption><thead><tr><th v-for="column in columns" :key="column.key" scope="col" :aria-sort="sortKey===column.key?(descending?'descending':'ascending'):'none'"><button @click="sort(column.key)">{{ column.label }} <span v-if="sortKey===column.key" aria-hidden="true">{{ descending?'↓':'↑' }}</span></button></th></tr></thead>
       <tbody><tr v-if="loading"><td colspan="8" class="diagnostic-empty"><span role="status">Загрузка договоров…</span></td></tr><tr v-for="row in (loading ? [] : rows)" :key="row.id" :class="{'is-selected':selectedId===row.id}" @click="selectedId=row.id" @dblclick="selectedId=row.id;open()"><td><span :class="row.direction==='INCOME'?'diagnostic-income':'diagnostic-expense'">{{ directionLabels[row.direction] }}</span></td><td><button :aria-pressed="selectedId===row.id" @click.stop="selectedId=row.id">{{ row.number }}</button></td><td>{{ formatDate(row.date) }}</td><td>{{ row.counterparty }}</td><td>{{ row.executor }}</td><td class="numeric">{{ row.buildings }}</td><td>{{ formatDate(row.finish) }}</td><td class="numeric">{{ money(row.amount) }}</td></tr>
       <tr v-if="!loading && !error && !rows.length"><td colspan="8" class="diagnostic-empty">{{ search ? 'По вашему запросу договоры не найдены.' : 'В этой вкладке пока нет договоров. Выберите другую вкладку.' }} <button v-if="search" @click="search=''">Сбросить поиск</button></td></tr></tbody>
      </table>
     </div>
     <footer class="diagnostic-summary">Показано: {{ rows.length }} <span v-if="selected">· Выбран: {{ selected.number }}</span></footer>
    </div>
    <aside class="diagnostic-actions" aria-label="Действия с договором"><ShareButton v-if="selected&&!trash" kind="odis-contract" :id="selected.id"/><button :disabled="loading||!rights.CREATE||trash" @click="create"><Icon name="lucide:file-plus-2"/>Новый договор</button><button :disabled="loading||!selected||trash" @click="open(false)"><Icon name="lucide:eye"/>Просмотр договора</button><button :disabled="loading||!selected||trash||!rights.UPDATE" @click="open(true)"><Icon name="lucide:pencil"/>Редактировать</button><button :disabled="loading||!selected||!rights.DELETE" @click="remove"><Icon name="lucide:trash-2"/>{{ trash?'Восстановить':'Удалить договор' }}</button><button :disabled="loading" @click="load">Обновить</button><button v-if="catalog.canManageTrash||trash" :disabled="loading" @click="trash=!trash">{{ trash?'Вернуться к договорам':'Корзина' }}</button></aside>
   </div>
  </div>
  <ContractEditor v-if="editorOpen" :contract="editing" :catalog="catalog" :read-only="editing ? (!editMode||!rights.UPDATE) : !rights.CREATE" :can-edit="rights.UPDATE" :can-remove="rights.DELETE" @edit="editMode=true" :can-create="rights.CREATE" @close="editorOpen=false" @save="saved"/>
 </section>
</template>
<style>
@import "~/assets/css/diagnostic-contracts.css";
</style>
