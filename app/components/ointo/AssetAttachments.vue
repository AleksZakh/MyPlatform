<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AttachmentPreview from './AttachmentPreview.vue';
import { canPreview, contentUrl, createAttachmentLoader, formatAttachmentDate, formatBytes, selectAttachments, type AttachmentKind, type AttachmentRow, type AttachmentState } from '~~/shared/ointo-attachments.mjs';
const props=defineProps<{assetId:number;kind:AttachmentKind}>();
const state=ref<AttachmentState>({status:'loading',data:[],storageStatus:null,error:''});
const query=ref(''), brokenImages=ref<number[]>([]), selectedId=ref<number|null>(null);
const headings:Record<AttachmentKind,string>={DOCUMENT:'Документы',PHOTO:'Фотографии',CERTIFICATE:'Метрологические сертификаты'};
const loader=createAttachmentLoader((url,signal)=>$fetch<unknown>(url,{signal,retry:0}),s=>{state.value=s;});
const all=computed(()=>selectAttachments(state.value.data,props.kind));
const visible=computed(()=>selectAttachments(state.value.data,props.kind,query.value));
const storageAvailable=computed(()=>state.value.status==='ready'&&state.value.storageStatus==='AVAILABLE');
const selected=computed(()=>storageAvailable.value?visible.value.find(row=>row.id===selectedId.value&&canPreview(row)):undefined);
function selectPreview(row:AttachmentRow){if(storageAvailable.value&&canPreview(row))selectedId.value=row.id;}
function closePreview(){selectedId.value=null;}
function reload(){closePreview();brokenImages.value=[];void loader.load(props.assetId);}
function imageFailed(id:number){if(!brokenImages.value.includes(id))brokenImages.value=[...brokenImages.value,id];}
function url(row:AttachmentRow,preview=false){return contentUrl(props.assetId,row,preview);}
function focusFile(id:number){
  const row=all.value.find(r=>r.id===id)
  if(!row){reload();return}
  query.value=row.originalName
  selectPreview(row)
}
defineExpose({focusFile})
onMounted(reload);
watch(()=>props.assetId,()=>{query.value='';reload();});
watch(()=>props.kind,()=>{query.value='';closePreview();});
watch(query,()=>{if(!selected.value)closePreview();});
onBeforeUnmount(()=>loader.cancel());
</script>
<template>
  <section class="ointo-attachments" :aria-label="headings[kind]" :aria-busy="state.status==='loading'">
    <header class="attachment-head">
      <div class="attachment-title"><Icon :name="kind==='PHOTO'?'lucide:images':kind==='CERTIFICATE'?'lucide:clipboard-check':'lucide:files'" aria-hidden="true"/><h3>{{ headings[kind] }}</h3><span v-if="state.status==='ready'" class="attachment-count">{{ all.length }}</span></div>
      <button type="button" :disabled="state.status==='loading'" @click="reload"><Icon name="lucide:refresh-cw" aria-hidden="true"/> Обновить</button>
    </header>
    <p v-if="kind==='CERTIFICATE'" class="attachment-info work-muted">Здесь собраны все свидетельства прибора. В истории обслуживания показаны только документы, выбранные для конкретной записи.</p>
    <p v-if="state.status==='loading'" class="work-empty" role="status">Загрузка вложений…</p>
    <div v-else-if="state.status==='error'" class="work-error" role="alert">{{ state.error }}</div>
    <template v-else>
      <div v-if="!storageAvailable" class="attachment-info" role="status"><Icon name="lucide:info" aria-hidden="true"/><span>{{ state.storageStatus==='UNCONFIGURED'?'Файловое хранилище в этом окружении не настроено. Доступны только сведения о вложениях.':'Файловое хранилище временно недоступно. Доступны только сведения о вложениях.' }}</span></div>
      <p v-if="!all.length" class="work-empty">Вложения этого вида пока не зарегистрированы.</p>
      <template v-else>
        <div class="attachment-filter"><input v-model="query" type="search" maxlength="200" placeholder="Поиск по имени файла или формату" aria-label="Поиск вложений"/><small class="work-muted">{{ visible.length }} из {{ all.length }}</small></div>
        <p v-if="!visible.length" class="work-empty">Нет вложений по заданному условию.</p>
        <div v-else class="attachment-body" :class="{'with-viewer':!!selected}">
        <div :class="kind==='PHOTO'?'attachment-gallery':'attachment-list'">
          <article v-for="row in visible" :key="row.id" class="attachment-item" :class="{'attachment-selected':selectedId===row.id}">
            <div v-if="kind==='PHOTO'" class="attachment-preview">
              <button v-if="storageAvailable&&row.previewKind==='IMAGE'&&canPreview(row)&&!brokenImages.includes(row.id)" type="button" class="attachment-thumbnail" :aria-label="`Открыть изображение ${row.originalName}`" @click="selectPreview(row)">
                <img :src="url(row,true)" :alt="row.originalName" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="imageFailed(row.id)" />
              </button>
              <div v-else class="attachment-placeholder"><Icon :name="row.previewKind==='IMAGE'?'lucide:image-off':'lucide:file-text'" aria-hidden="true"/><small>{{ row.previewKind==='PDF'?'PDF — откройте просмотр':row.previewKind==='IMAGE'?'Изображение недоступно':row.scanStatus==='NOT_SCANNED'?'Предпросмотр не разрешён или формат не поддерживается':'Предпросмотр недоступен для этого формата' }}</small></div>
            </div>
            <div class="attachment-details">
              <Icon v-if="kind!=='PHOTO'" class="attachment-file-icon" :name="row.previewKind==='IMAGE'?'lucide:image':'lucide:file-text'" aria-hidden="true"/>
              <div class="attachment-file-name"><strong :title="row.originalName">{{ row.originalName||'Без названия' }}</strong><small class="work-muted">{{ row.extension.toUpperCase() }} · {{ formatBytes(row.bytes) }}</small><small class="work-muted">Добавлен в Space: {{ formatAttachmentDate(row.createdAt) }}</small><small v-if="row.scanStatus==='NOT_SCANNED'" class="attachment-unscanned" role="status">Не проверен антивирусом{{ row.downloadAllowed?' — открывайте с осторожностью':' — скачивание закрыто' }}</small></div>
            </div>
            <div v-if="storageAvailable&&row.downloadAllowed" class="attachment-actions">
              <button v-if="canPreview(row)" type="button" :aria-pressed="selectedId===row.id" :aria-label="`Предпросмотр ${row.originalName}`" @click="selectPreview(row)"><Icon name="lucide:eye" aria-hidden="true"/> Просмотр</button>
              <a :href="url(row)" target="_blank" rel="noopener noreferrer" :aria-label="`Скачать ${row.originalName}`"><Icon name="lucide:download" aria-hidden="true"/> Скачать</a>
            </div>
          </article>
        </div>
        <AttachmentPreview v-if="selected" :key="`${assetId}:${selected.id}`" :asset-id="assetId" :row="selected" @close="closePreview"/>
        </div>
      </template>
    </template>
  </section>
</template>
<style scoped>
.ointo-attachments{display:flex;flex-direction:column;gap:10px;min-width:0;color:var(--work-text)}
.attachment-head,.attachment-title,.attachment-filter,.attachment-details,.attachment-actions{display:flex;align-items:center;gap:8px;min-width:0}
.attachment-head{justify-content:space-between;flex-wrap:wrap;padding-bottom:8px;border-bottom:1px solid var(--work-line)}
.attachment-head button,.attachment-actions a,.attachment-actions button{display:inline-flex;align-items:center;justify-content:center;gap:5px;font-size:12px;white-space:nowrap;padding:5px 9px}
.attachment-title h3{font-size:14px;font-weight:650;margin:0}.attachment-count{padding:1px 7px;border:1px solid var(--work-line);border-radius:10px;font-size:12px;color:var(--work-muted)}
.attachment-info{display:flex;align-items:flex-start;gap:8px;overflow-wrap:anywhere;border:1px solid var(--work-line);border-radius:6px;padding:9px;background:var(--work-bg);color:var(--work-muted);font-size:12px;margin:0}
.attachment-info :deep(.iconify),.attachment-title :deep(.iconify){flex-shrink:0;width:18px;height:18px;color:var(--work-accent)}
.attachment-filter input{flex:1;max-width:420px}.attachment-filter small{white-space:nowrap}
.attachment-list,.attachment-gallery{display:grid;gap:7px;min-width:0}.attachment-gallery{grid-template-columns:repeat(auto-fill,minmax(min(230px,100%),1fr));gap:10px}
.attachment-item{display:flex;align-items:center;gap:10px;min-width:0;padding:8px 10px;border:1px solid var(--work-line);border-radius:6px;background:var(--work-panel)}
.attachment-details{flex:1;align-items:flex-start;overflow:hidden}.attachment-file-icon{flex:none;width:25px;height:25px;color:var(--work-accent)}
.attachment-file-name{display:flex;flex-direction:column;gap:2px;min-width:0;width:100%}.attachment-file-name strong{font-size:13px;font-weight:550;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;line-height:1.4}.attachment-file-name small{overflow-wrap:anywhere}
.attachment-unscanned{font-weight:600;color:var(--work-text);border-left:3px solid #bd8b32;padding-left:5px}.attachment-actions{flex:none;flex-wrap:wrap;justify-content:flex-end}.attachment-actions a,.attachment-actions button{border:1px solid var(--work-line);border-radius:6px;background:var(--work-panel);color:var(--work-text);text-decoration:none}.attachment-actions a:hover,.attachment-actions button:hover{border-color:var(--work-accent);color:var(--work-accent)}.attachment-actions a:focus-visible,.attachment-actions button:focus-visible,.attachment-thumbnail:focus-visible{outline:2px solid var(--work-accent);outline-offset:2px}
.attachment-gallery .attachment-item{flex-direction:column;align-items:stretch;gap:8px}.attachment-gallery .attachment-details{flex:1 1 auto}.attachment-preview{aspect-ratio:4/3;background:var(--work-bg);border:1px solid var(--work-line);border-radius:5px;overflow:hidden;display:flex;align-items:center;justify-content:center}.attachment-thumbnail{display:block;width:100%;height:100%;padding:0;border:0;background:transparent;cursor:zoom-in}.attachment-preview img{display:block;width:100%;height:100%;object-fit:contain}.attachment-placeholder{display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;padding:8px;color:var(--work-muted)}.attachment-placeholder :deep(.iconify){width:30px;height:30px;color:var(--work-accent)}
@media(max-width:650px){.attachment-list .attachment-item{align-items:stretch;flex-direction:column}.attachment-filter{flex-wrap:wrap}.attachment-filter input{max-width:none}.attachment-actions{justify-content:flex-start}}
.ointo-attachments{container-type:inline-size}.attachment-body{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;align-items:start;min-width:0}.attachment-body.with-viewer{grid-template-columns:minmax(240px,32%) minmax(0,1fr)}.with-viewer>.attachment-list,.with-viewer>.attachment-gallery{max-height:calc(clamp(320px,54dvh,660px) + 96px);overflow:auto;align-content:start;overscroll-behavior:contain}.with-viewer .attachment-list .attachment-item{flex-direction:column;align-items:stretch}.with-viewer .attachment-actions{justify-content:flex-end}.attachment-selected{border-color:var(--work-accent);box-shadow:inset 0 0 0 1px var(--work-accent)}.attachment-actions button[aria-pressed="true"]{border-color:var(--work-accent);color:var(--work-accent)}
@container (max-width:760px){.attachment-body.with-viewer{grid-template-columns:minmax(0,1fr)}.with-viewer>.ointo-viewer{grid-row:1}.with-viewer>.attachment-list,.with-viewer>.attachment-gallery{max-height:300px}.with-viewer .attachment-list .attachment-item{flex-direction:row;align-items:center}}
@container (max-width:440px){.with-viewer .attachment-list .attachment-item{flex-direction:column;align-items:stretch}}
</style>
