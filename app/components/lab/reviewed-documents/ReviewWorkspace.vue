<script setup lang="ts">
import { REVIEWED_DOCUMENTS_TITLE } from '~~/shared/lab-reviewed-documents/catalog';

// This release contains the workspace only, not a data service.
// Do not display fake records, zero statistics or active write/export controls.
const columns = [
  { label: '№ п/п', width: 68 },
  { label: 'Договор / гарантийное письмо', width: 210 },
  { label: 'Объект', width: 290 },
  { label: 'Дата входящего письма / задачи ОТД', width: 158 },
  { label: '№ входящего письма / задачи ОТД', width: 170 },
  { label: 'Проверил', width: 165 },
  { label: 'Поставщик смеси', width: 180 },
  { label: 'Подрядчик', width: 180 },
  { label: 'Слой / конструктив', width: 180 },
  { label: 'Смесь / карта', width: 180 },
  { label: 'Код документа', width: 110 },
  { label: '№ состава', width: 145 },
  { label: 'Статус рассмотрения', width: 155 },
  { label: 'Примечание', width: 220 },
  { label: 'Вложения / ссылки', width: 145 },
];
</script>

<template>
  <section class="rrd-workspace" :aria-label="REVIEWED_DOCUMENTS_TITLE">
    <header class="rrd-header">
      <div class="rrd-heading">
        <Icon name="streamline-freehand-color:office-stamp-document" size="22" aria-hidden="true" />
        <h1>{{ REVIEWED_DOCUMENTS_TITLE }}</h1>
      </div>
      <div class="rrd-tools" aria-label="Функции реестра">
        <UButton icon="lucide:plus" color="primary" disabled>Создать запись</UButton>
        <UButton icon="lucide:filter" color="neutral" variant="outline" disabled>Фильтры</UButton>
        <UButton icon="lucide:download" color="neutral" variant="outline" disabled>Excel</UButton>
      </div>
    </header>
    <div class="rrd-notice" role="status">
      <Icon name="lucide:info" size="18" aria-hidden="true" />
      <span>Подраздел находится в разработке. Подключение данных, создание и редактирование записей пока недоступны.</span>
    </div>
    <div class="rrd-table-scroll" tabindex="0" aria-label="Предварительная структура таблицы реестра">
      <table class="rrd-table">
        <colgroup>
          <col v-for="column in columns" :key="column.label" :style="{ width: `${column.width}px` }" />
        </colgroup>
        <thead><tr><th v-for="column in columns" :key="column.label" scope="col">{{ column.label }}</th></tr></thead>
      </table>
      <div class="rrd-empty">
        <Icon name="lucide:clipboard-list" size="32" aria-hidden="true" />
        <p>Источник данных ещё не подключён</p>
        <span>Это предварительная структура реестра, а не список документов.</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.rrd-workspace{position:absolute;inset:0;display:flex;flex-direction:column;min-width:0;min-height:0;gap:8px;padding:8px;overflow:hidden;color:var(--space-erg-text,var(--ui-text));background:var(--space-erg-panel,var(--ui-bg));border:1px solid var(--space-erg-line,var(--ui-border));border-radius:8px}
.rrd-header{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;flex:none;padding:4px 2px}
.rrd-heading,.rrd-tools,.rrd-notice{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rrd-heading h1{font-size:16px;line-height:1.4;font-weight:600;margin:0}
.rrd-tools{justify-content:flex-end}
.rrd-notice{flex:none;flex-wrap:nowrap;padding:8px 10px;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px;background:var(--space-erg-raised,var(--ui-bg-elevated));font-size:13px;color:var(--space-erg-muted,var(--ui-text-muted))}
.rrd-notice :deep(svg){flex:none}
.rrd-table-scroll{flex:1;min-width:0;min-height:0;overflow:auto;position:relative;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px;scrollbar-width:thin}
.rrd-table{table-layout:fixed;width:2556px;border-collapse:separate;border-spacing:0;font-size:12px}
.rrd-table th{position:sticky;top:0;z-index:1;text-align:left;vertical-align:middle;padding:8px;line-height:1.4;white-space:normal;overflow-wrap:anywhere;border-bottom:1px solid var(--space-erg-line,var(--ui-border));border-right:1px solid var(--space-erg-line,var(--ui-border));background:var(--space-erg-raised,var(--ui-bg-elevated));font-weight:600}
.rrd-empty{position:sticky;left:0;width:100%;display:flex;flex-direction:column;align-items:center;gap:7px;padding:42px 12px;text-align:center;color:var(--space-erg-muted,var(--ui-text-muted));font-size:13px}
.rrd-empty p{font-weight:600;margin:0;color:var(--space-erg-text,var(--ui-text))}
@media(max-width:900px){.rrd-heading h1{font-size:14px}.rrd-empty{padding-top:24px}}
</style>
