<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { contentUrl, formatBytes, type AttachmentRow } from '~~/shared/ointo-attachments.mjs';
const props=defineProps<{assetId:number;row:AttachmentRow}>();
const emit=defineEmits<{close:[]}>();
const viewport=ref<HTMLElement|null>(null), heading=ref<HTMLElement|null>(null);
const availableWidth=ref(640), zoom=ref(100), page=ref(1), pages=ref(0), rotation=ref(0);
const loading=ref(true), error=ref('');
let resize:ResizeObserver|undefined;
const isPdf=computed(()=>props.row.previewKind==='PDF');
const source=computed(()=>contentUrl(props.assetId,props.row,true));
// The PDF is fetched through the same authenticated API. No iframe, HTML,
// document links, text/annotation layer or interactive forms are rendered.
const pdfSource=computed(()=>({url:source.value,disableRange:true,isEvalSupported:false,enableXfa:false,maxImageSize:40_000_000}));
const renderWidth=computed(()=>Math.max(120,Math.min(1600,Math.floor(availableWidth.value*zoom.value/100))));
function failed(){loading.value=false;error.value='Не удалось отобразить файл. Возможно, он повреждён, защищён паролем или использует неподдерживаемый формат. Можно скачать оригинал.';}
const Pdf=defineAsyncComponent({loader:()=>import('vue-pdf-embed'),onError(_error,_retry,fail){failed();fail();}});
function pdfLoaded(doc:{numPages:number}){if(!Number.isSafeInteger(doc.numPages)||doc.numPages<1){failed();return;}pages.value=doc.numPages;}
function rendered(){loading.value=false;}
function passwordRequired(){loading.value=false;error.value='Документ защищён паролем. Предпросмотр недоступен; можно скачать оригинал.';}
function move(delta:number){const next=page.value+delta;if(next>=1&&next<=pages.value)page.value=next;}
function changeZoom(delta:number){zoom.value=Math.max(50,Math.min(200,zoom.value+delta));}
function fit(){zoom.value=100;viewport.value?.scrollTo({top:0,left:0});}
watch(page,()=>{loading.value=true;viewport.value?.scrollTo({top:0,left:0});});
onMounted(()=>{
  if(viewport.value){const el=viewport.value;const measure=()=>{availableWidth.value=Math.max(120,el.clientWidth-28);};measure();if(typeof ResizeObserver!=='undefined'){resize=new ResizeObserver(measure);resize.observe(el);}}
  heading.value?.focus({preventScroll:true});
});
onBeforeUnmount(()=>resize?.disconnect());
</script>
<template>
  <section class="ointo-viewer" :aria-label="`Предпросмотр: ${row.originalName}`" :aria-busy="loading&&!error">
    <header class="viewer-header">
      <div class="viewer-name"><strong ref="heading" tabindex="-1" :title="row.originalName">{{ row.originalName||'Без названия' }}</strong><small>{{ row.extension.toUpperCase() }} · {{ formatBytes(row.bytes) }}</small></div>
      <a :href="contentUrl(assetId,row)" :aria-label="`Скачать ${row.originalName}`" title="Скачать оригинал"><Icon name="lucide:download" aria-hidden="true"/></a>
      <button type="button" title="Закрыть предпросмотр" aria-label="Закрыть предпросмотр" @click="emit('close')"><Icon name="lucide:x" aria-hidden="true"/></button>
    </header>
    <div v-if="row.scanStatus==='NOT_SCANNED'" class="viewer-warning"><Icon name="lucide:alert-triangle" aria-hidden="true"/> Файл не проверен антивирусом.</div>
    <div class="viewer-tools" aria-label="Управление предпросмотром">
      <template v-if="isPdf">
        <button type="button" :disabled="page<=1||!pages||!!error" title="Предыдущая страница" aria-label="Предыдущая страница" @click="move(-1)"><Icon name="lucide:chevron-left" aria-hidden="true"/></button>
        <span class="viewer-page" aria-live="polite">{{ page }} / {{ pages||'—' }}</span>
        <button type="button" :disabled="page>=pages||!!error" title="Следующая страница" aria-label="Следующая страница" @click="move(1)"><Icon name="lucide:chevron-right" aria-hidden="true"/></button>
        <span class="viewer-divider" aria-hidden="true"/>
      </template>
      <button type="button" :disabled="zoom<=50||!!error" title="Уменьшить" aria-label="Уменьшить" @click="changeZoom(-25)"><Icon name="lucide:minus" aria-hidden="true"/></button>
      <span class="viewer-page">{{ zoom }}%</span>
      <button type="button" :disabled="zoom>=200||!!error" title="Увеличить" aria-label="Увеличить" @click="changeZoom(25)"><Icon name="lucide:plus" aria-hidden="true"/></button>
      <button type="button" :disabled="!!error" title="По ширине области" aria-label="По ширине области" @click="fit"><Icon name="lucide:maximize" aria-hidden="true"/></button>
      <button v-if="isPdf" type="button" :disabled="!!error" title="Повернуть страницу" aria-label="Повернуть страницу" @click="rotation=(rotation+90)%360"><Icon name="lucide:rotate-cw" aria-hidden="true"/></button>
    </div>
    <div ref="viewport" class="viewer-viewport">
      <p v-if="error" class="viewer-error" role="alert">{{ error }}</p>
      <template v-else>
        <p v-if="loading" class="viewer-loading" role="status">Загрузка предпросмотра…</p>
        <ClientOnly v-if="isPdf">
          <div class="viewer-paper" :style="{width: `${renderWidth}px`}">
            <Pdf :source="pdfSource" :page="page" :width="renderWidth" :rotation="rotation" :scale="1" :annotation-layer="false" :text-layer="false" :forms="false" @loaded="pdfLoaded" @rendered="rendered" @loading-failed="failed" @rendering-failed="failed" @password-requested="passwordRequired"/>
          </div>
        </ClientOnly>
        <img v-else class="viewer-image" :src="source" :alt="row.originalName" :style="{width:`${renderWidth}px`}" decoding="async" referrerpolicy="no-referrer" @load="rendered" @error="failed"/>
      </template>
    </div>
  </section>
</template>
<style scoped>
.ointo-viewer{min-width:0;align-self:start;border:1px solid var(--work-line);border-radius:7px;overflow:hidden;background:var(--work-panel);color:var(--work-text);display:flex;flex-direction:column}
.viewer-header,.viewer-tools{display:flex;align-items:center;gap:5px;padding:7px 9px;background:var(--work-bg);border-bottom:1px solid var(--work-line)}
.viewer-name{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}.viewer-name strong{font-size:13px;overflow-wrap:anywhere;line-height:1.35;font-weight:600}.viewer-name small{font-size:11px;color:var(--work-muted)}
.viewer-header button,.viewer-header a,.viewer-tools button{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:3px;border:1px solid var(--work-line);border-radius:5px;color:var(--work-text);background:var(--work-panel);text-decoration:none}.viewer-header button:hover,.viewer-header a:hover,.viewer-tools button:hover:not(:disabled){color:var(--work-accent);border-color:var(--work-accent)}.viewer-tools button:disabled{opacity:.4;cursor:default}.viewer-header :deep(.iconify),.viewer-tools :deep(.iconify){width:16px;height:16px}.viewer-tools{flex-wrap:wrap;justify-content:center}.viewer-page{font-size:12px;min-width:42px;text-align:center;font-variant-numeric:tabular-nums}.viewer-divider{height:20px;border-left:1px solid var(--work-line);margin:0 3px}
.viewer-warning{display:flex;align-items:center;gap:6px;padding:6px 10px;font-size:11px;font-weight:550;border-left:3px solid #bd8b32;border-bottom:1px solid var(--work-line);color:var(--work-text)}.viewer-warning :deep(.iconify){flex:none;color:#bd8b32;width:15px;height:15px}
.viewer-viewport{min-width:0;min-height:300px;height:clamp(320px,54dvh,660px);overflow:auto;overscroll-behavior:contain;padding:12px;background:var(--work-bg)}.viewer-paper{margin:0 auto;background:white;box-shadow:0 1px 5px #0003;min-width:0}.viewer-paper :deep(canvas){display:block}.viewer-image{display:block;max-width:none;height:auto;object-fit:contain;margin:0 auto}.viewer-loading,.viewer-error{font-size:12px;text-align:center;padding:12px;color:var(--work-muted)}.viewer-error{color:var(--work-text);border:1px solid var(--work-line);border-radius:5px;background:var(--work-panel)}
.viewer-header a:focus-visible,.viewer-header button:focus-visible,.viewer-tools button:focus-visible{outline:2px solid var(--work-accent);outline-offset:1px}
</style>
