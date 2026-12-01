<script setup lang="ts">
import {ref} from 'vue';
import Modal from '../work/Modal.vue';
import {TILE_FIELDS,DEFAULT_TILE_FIELDS,type TileField} from '~~/shared/utils/upts-tile-fields';
const props=defineProps<{fields:TileField[]}>();
const emit=defineEmits<{save:[TileField[]];close:[]}>();
const selected=ref([...props.fields]);
function toggle(key:TileField){selected.value=selected.value.includes(key)?selected.value.filter(k=>k!==key):[...selected.value,key];}
function move(i:number,delta:number){const n=i+delta;if(n<0||n>=selected.value.length)return;const items=[...selected.value];[items[i],items[n]]=[items[n]!,items[i]!];selected.value=items;}
</script>
<template><Modal title="Поля реестра объектов" @close="emit('close')"><form class="work-form" @submit.prevent="emit('save',selected)"><p class="work-muted">Личные настройки в этом браузере. Можно убрать все поля. Первое выбранное поле выделяется жирным. Настройки используются в плитках и таблице. На плитке количество работ всегда показано вторым значком справа; флажок «Количество работ» управляет колонкой таблицы. Кнопки действий и сотрудник в футере остаются доступны.</p><div class="tile-fields"><label v-for="(label,key) in TILE_FIELDS" :key="key"><input type="checkbox" :checked="selected.includes(key)" @change="toggle(key)"/>{{label}}</label></div><ol><li v-for="(key,i) in selected" :key="key">{{TILE_FIELDS[key]}} <button type="button" :disabled="i===0" :aria-label="'Поднять '+TILE_FIELDS[key]" @click="move(i,-1)">↑</button> <button type="button" :disabled="i===selected.length-1" :aria-label="'Опустить '+TILE_FIELDS[key]" @click="move(i,1)">↓</button></li></ol><div class="work-actions"><button type="button" @click="selected=[...DEFAULT_TILE_FIELDS]">По умолчанию</button><button class="work-primary" type="submit">Сохранить</button><button type="button" @click="emit('close')">Отмена</button></div></form></Modal></template>
<style scoped>.tile-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.tile-fields label{display:flex;flex-direction:row;align-items:center;gap:6px}li{padding:3px 0}li button{padding:2px 7px}</style>
