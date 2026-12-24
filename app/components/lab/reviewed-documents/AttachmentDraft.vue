<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {notify,errors}=useReviewFeedback()
import {MAX_REVIEW_FILES,MAX_REVIEW_PDF_BYTES,parseReviewLink,type ReviewLink} from '~~/shared/lab-reviewed-documents/attachments';
const files=defineModel<File[]>('files',{required:true});const links=defineModel<ReviewLink[]>('links',{required:true});
const url=ref(''),label=ref(''),error=ref('');
function select(e:Event){const input=e.target as HTMLInputElement;error.value='';const next=[...files.value,...Array.from(input.files||[])];input.value='';if(next.length>MAX_REVIEW_FILES||next.some(f=>!f.name.toLowerCase().endsWith('.pdf')||f.size<=0||f.size>MAX_REVIEW_PDF_BYTES)||next.reduce((s,f)=>s+f.size,0)>20*1024*1024){error.value='До 10 PDF, по 10 МиБ, суммарно до 20 МиБ.';return;}files.value=next;}
function addLink(){error.value='';try{if(links.value.length>=MAX_REVIEW_FILES)throw Error('До 10 ссылок за запрос.');const link=parseReviewLink({url:url.value,label:label.value});links.value=[...links.value,link];url.value='';label.value='';}catch(e){error.value=e instanceof Error?e.message:'Некорректная ссылка.';}}

errors(()=>error.value)
watch(()=>files.value.length+links.value.length,(n,old)=>{if(n!==old)notify(n>old?'Вложение добавлено в форму':'Вложение удалено из формы','','info')})
</script>
<template><div class="flex flex-col gap-3 min-w-0 text-sm">
 <label class="flex flex-col gap-1">PDF-файлы (до 10 МиБ каждый, до 20 МиБ суммарно)<input type="file" multiple accept=".pdf,application/pdf" class="w-full border border-default rounded p-2" @change="select"/></label>
 <div v-for="(f,i) in files" :key="i" class="flex items-center gap-2 border border-default rounded p-2"><Icon name="lucide:file-text"/><span class="flex-1 break-all">{{ f.name }} · {{ (f.size/1024/1024).toFixed(2) }} МиБ</span><UButton color="error" variant="ghost" icon="lucide:x" aria-label="Убрать файл" @click="files=files.filter((_,j)=>j!==i)"/></div>
 <div class="grid grid-cols-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] gap-2 items-end"><label class="flex flex-col gap-1">Ссылка HTTP(S)<input v-model="url" class="border border-default rounded p-2 w-full" placeholder="https://…" maxlength="2048"/></label><label class="flex flex-col gap-1">Название<input v-model="label" class="border border-default rounded p-2 w-full" maxlength="250"/></label><UButton type="button" icon="lucide:plus" @click="addLink">Добавить ссылку</UButton></div>
 <div v-for="(l,i) in links" :key="i" class="flex items-center gap-2 border border-default rounded p-2"><Icon name="lucide:link"/><span class="flex-1 break-all">{{ l.label||l.url }}<span v-if="l.label" class="block text-xs opacity-70">{{ l.url }}</span></span><UButton color="error" variant="ghost" icon="lucide:x" aria-label="Убрать ссылку" @click="links=links.filter((_,j)=>j!==i)"/></div>
 <p v-if="error" role="alert" class="text-red-600 dark:text-red-400">{{ error }}</p>
</div></template>
