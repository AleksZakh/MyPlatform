<script setup lang="ts">
import {ref,watch,onBeforeUnmount} from 'vue';
import type {UptsReferencePage} from '~~/shared/types/upts-references';
const props=defineProps<{road?:string|null;address?:string|null}>();
const emit=defineEmits<{ 'update:road':[string];'update:address':[string] }>();
const roads=ref<UptsReferencePage['items']>([]),places=ref<UptsReferencePage['items']>([]),error=ref('');
let timer:ReturnType<typeof setTimeout>|undefined,serial=0;
async function load(){const n=++serial;try{const [r,p]=await Promise.all([$fetch<UptsReferencePage>('/api/upts/references',{query:{kind:'ROAD',q:props.road||''}}),props.road?$fetch<UptsReferencePage>('/api/upts/references',{query:{kind:'LOCATION',road:props.road,q:props.address||''}}):Promise.resolve({items:[],more:false})]);if(n!==serial)return;roads.value=r.items;places.value=p.items;error.value='';}catch{if(n===serial)error.value='Не удалось загрузить справочники.';}}
watch(()=>[props.road,props.address],()=>{++serial;clearTimeout(timer);timer=setTimeout(load,250);},{immediate:true});
onBeforeUnmount(()=>{++serial;clearTimeout(timer)});
function roadChanged(event:Event){emit('update:road',(event.target as HTMLInputElement).value);emit('update:address','');places.value=[];}
</script>
<template><label>Объект<input :value="road||''" @input="roadChanged" list="upts-road-reference" maxlength="500" placeholder="Поиск автомобильной дороги" autocomplete="off"/><datalist id="upts-road-reference"><option v-for="r in roads" :key="r.id" :value="r.name"/></datalist></label><label>Местоположение (область, район)<input :value="address||''" @input="emit('update:address',($event.target as HTMLInputElement).value)" :disabled="!road" list="upts-location-reference" maxlength="500" placeholder="Поиск по выбранной дороге" autocomplete="off"/><datalist id="upts-location-reference"><option v-for="p in places" :key="p.id" :value="p.name"/></datalist><small v-if="error" role="alert">{{error}} <button type="button" @click="load">Повторить</button></small></label></template>
