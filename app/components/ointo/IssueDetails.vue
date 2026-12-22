<script setup lang="ts">
import {displayRegistryDate as fmt} from '~~/shared/ointo-registry'
import type {IssuePreview} from '~~/shared/ointo-issues'
defineProps<{doc:Omit<IssuePreview,'digest'>;note:string;manual:boolean;review?:boolean}>()
defineEmits<{open:[id:number]}>()
</script>
<template>
  <div class="summary">
    <div><small>Получатель</small><strong>{{ doc.recipient }}</strong></div>
    <div><small>Дата выдачи</small>{{ fmt(doc.day) }}</div>
    <div v-if="doc.dueDate"><small>Вернуть до</small>{{ fmt(doc.dueDate) }}</div>
    <div v-else><small>Место хранения</small>{{ doc.location }} · {{ manual?'Выбор партии вручную':'FIFO' }}</div>
  </div>
  <p v-if="review" class="hint">{{ doc.dueDate?'Фактическим владельцем всех перечисленных позиций станет получатель. МОЛ и место хранения сохранятся.':'Материал будет списан с остатка без обязательства возврата.' }}</p>
  <div class="detail">
    <table v-if="doc.dueDate">
      <thead><tr><th>Код</th><th>Оборудование</th><th>Инв. / заводской №</th><th>Прежний владелец</th><th>МОЛ</th><th>Место хранения</th><th v-if="!review">Состояние</th></tr></thead>
      <tbody><tr v-for="a in doc.assets" :key="a.id">
        <td><b v-if="review">{{ a.code }}</b><button v-else type="button" @click="$emit('open',a.id)">{{ a.code }}</button></td>
        <td>{{ a.name }}<small v-if="a.rootId!==a.id">В составе {{ doc.assets.find(x=>x.id===a.rootId)?.code }}</small></td>
        <td>{{ a.inventory||'—' }}<small>{{ a.serial||'—' }}</small></td>
        <td>{{ a.holder }}</td><td>{{ a.mol }}</td><td>{{ a.location }}</td>
        <td v-if="!review">{{ a.onLoan===false?'Возвращено':'На руках' }}</td>
      </tr></tbody>
    </table>
    <table v-else>
      <thead><tr><th>Материал</th><th>Партия</th><th>Поступление</th><th v-if="review">Доступно</th><th>{{ review?'Выдать':'Выдано' }}</th></tr></thead>
      <tbody><tr v-for="l in doc.lots" :key="l.id"><td>{{ l.name }}</td><td>{{ l.number }}</td><td>{{ fmt(l.day) }}</td>
        <td v-if="review">{{ l.balance.replace('.',',') }} {{ l.unit }}</td><td><b>{{ l.quantity.replace('.',',') }} {{ l.unit }}</b></td>
      </tr></tbody>
    </table>
  </div>
  <p v-if="note" class="note">{{ note }}</p>
</template>
<style scoped>
.summary{display:flex;flex-wrap:wrap;gap:18px 42px;border:1px solid var(--work-line);background:var(--work-bg);border-radius:7px;padding:16px;margin-bottom:14px;overflow-wrap:anywhere}
small{display:block;color:var(--work-muted);margin-bottom:4px}.note{white-space:pre-wrap;overflow-wrap:anywhere}
.hint{margin:12px 0}.detail{overflow:auto}
table{width:100%;min-width:640px;border-collapse:collapse}
th,td{padding:10px;text-align:left;border-bottom:1px solid var(--work-line);max-width:240px;overflow-wrap:anywhere}
th{background:var(--work-bg)}.detail button{padding:2px 5px;color:var(--work-accent)}
</style>
