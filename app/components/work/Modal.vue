<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { useRecordWindow } from '../../composables/useRecordWindow';
const props=defineProps<{expandable?:boolean;preventClose?:boolean;title:string;subtitle?:string;icon?:string;fullHeight?:boolean;wide?:boolean;viewportWidth?:boolean;fixedSections?:boolean;workCard?:boolean;greyHeader?:boolean;compactHeight?:boolean;contentHeight?:number;tall?:boolean}>(); const emit=defineEmits<{close:[]}>(); const dialog=ref<HTMLDialogElement>();
const expanded=props.expandable ? useRecordWindow().expanded : ref(false)
function requestClose(){if(!props.preventClose)emit('close')}
let previous:HTMLElement|null=null;
onMounted(()=>{previous=document.activeElement as HTMLElement;dialog.value?.showModal();});
onBeforeUnmount(()=>{dialog.value?.close();previous?.focus();});
</script>
<template>
 <Teleport to="body"><dialog ref="dialog" class="work-root work-dialog" :aria-label="title" :class="{'work-dialog-expanded':expandable&&expanded,'work-dialog-has-footer':!!$slots.footer,'work-dialog-tall':tall,'work-dialog-work-card':workCard,'work-dialog-grey-header':greyHeader,'work-dialog-compact-height':compactHeight,'work-dialog-full-height':fullHeight,'work-dialog-wide':wide,'work-dialog-viewport-width':viewportWidth,'work-dialog-fixed-sections':fixedSections}" :style="compactHeight ? {'--work-dialog-height':(contentHeight || 820)+'px'} : undefined" @cancel.prevent="requestClose" @close="emit('close')">
  <header class="work-modal-head"><div><h2 :class="{'work-modal-title-with-icon':icon}"><Icon v-if="icon" :name="icon" aria-hidden="true" /><slot name="title">{{ title }}</slot></h2><p v-if="subtitle" class="work-muted">{{ subtitle }}</p></div><div class="work-window-buttons">
    <button v-if="expandable" type="button" class="work-window-size" :aria-label="expanded?'Свернуть окно':'Развернуть окно'" :title="expanded?'Свернуть окно':'Развернуть окно'" :aria-pressed="expanded" @click="expanded=!expanded">
      <Icon :name="expanded?'lucide:minimize-2':'lucide:maximize-2'" aria-hidden="true"/><span class="work-window-caption">{{ expanded?'Свернуть':'Развернуть' }}</span>
    </button>
    <button type="button" class="work-icon-btn" :disabled="preventClose" aria-label="Закрыть" @click="requestClose">×</button>
  </div></header>
  <div class="work-modal-body"><slot /></div>
  <footer v-if="$slots.footer" class="work-modal-foot"><slot name="footer" /></footer>
 </dialog></Teleport>
</template>
<style scoped>
.work-modal-title-with-icon{display:flex;align-items:center;gap:10px}.work-modal-title-with-icon :deep(.iconify){width:26px;height:26px;flex-shrink:0}
.work-dialog-fixed-sections .work-modal-body{overflow:hidden;display:flex;flex-direction:column;padding:14px 20px}
.work-dialog-wide{width:min(1120px,calc(100vw - 28px))}
.work-dialog.work-dialog-viewport-width{width:calc(100vw - 24px);max-width:calc(100vw - 24px)}
.work-dialog-full-height{height:calc(100dvh - 32px);max-height:calc(100dvh - 32px)}
.work-dialog-full-height[open]{display:flex;flex-direction:column}
.work-dialog-full-height .work-modal-head{flex:0 0 auto}
.work-dialog-full-height .work-modal-body{flex:1 1 auto;min-height:0;max-height:none}
@media(max-width:520px){.work-dialog-full-height{height:calc(100dvh - 20px);max-height:calc(100dvh - 20px)}}
.work-dialog.work-dialog-compact-height{height:min(var(--work-dialog-height,820px),calc(100dvh - 32px))}
.work-dialog.work-dialog-tall{height:min(var(--work-dialog-height,1040px),calc(100dvh - 12px));max-height:calc(100dvh - 12px)}
.work-dialog-work-card .work-modal-head,.work-dialog-grey-header .work-modal-head{background:#e8e8ea}.work-dialog-work-card .work-modal-body{padding:0}
:global(html.dark .work-dialog-work-card .work-modal-head),:global(html.dark .work-dialog-grey-header .work-modal-head){background:#465765}

.work-window-buttons,.work-window-size{display:flex;align-items:center;gap:8px;flex:none}
.work-window-buttons .work-window-size{font-size:13px;padding:6px 10px;line-height:1.4}
.work-dialog-has-footer[open],.work-dialog-expanded[open]{display:flex;flex-direction:column;min-height:0;overflow:hidden}
.work-dialog-has-footer .work-modal-head{padding:10px 18px;flex:none;gap:10px}
.work-dialog-has-footer .work-modal-head>div:first-child{min-width:0;overflow-wrap:anywhere}
.work-dialog-has-footer .work-modal-head h2{font-size:16px;line-height:1.35;max-height:4.05em;overflow:auto;align-items:flex-start;margin:0}
.work-dialog-has-footer .work-modal-head p{font-size:12px;margin:2px 0 0}
.work-dialog-has-footer .work-modal-body{min-height:0;min-width:0;max-height:none;flex:1 1 auto;padding:12px 16px}
.work-dialog-has-footer.work-dialog-fixed-sections .work-modal-body{padding:10px 12px 0}
.work-modal-foot{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;flex:none;margin:0;padding:11px 18px;border-top:1px solid var(--work-line);background:var(--work-bg)}
.work-dialog.work-dialog-expanded[open]{inset:0;margin:0;width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;border-radius:0}
@media(max-width:640px),(max-height:480px){
 .work-window-size .work-window-caption{display:none}
 .work-window-buttons .work-window-size{height:34px;width:34px;justify-content:center;padding:5px;font-size:17px}
 .work-dialog-has-footer .work-modal-head,.work-modal-foot{padding:7px 10px}
 .work-dialog-has-footer .work-modal-head h2{font-size:14px}
 .work-dialog-has-footer.work-dialog-fixed-sections .work-modal-body{padding:5px 7px 0}
}
</style>
