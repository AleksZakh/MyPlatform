<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { isAccessStructureTool, type NavigationData, type NavigationItem } from '~~/shared/navigation/catalog';
import type { AdminDashboardActivity, AdminDashboardSummary, DashboardPeriodDays, DashboardChartMode, DashboardRecentEvent } from '~~/shared/types/admin-dashboard';
import { useWebSocketStore } from '~/stores/websocket.store';
import AdminActivityChart from './AdminActivityChart.vue';
const props = defineProps<{ navigation: NavigationData | null; summary: AdminDashboardSummary | null;
  activity: AdminDashboardActivity | null; recent: DashboardRecentEvent[] | null; days: DashboardPeriodDays;
  loading: boolean; activityLoading: boolean; recentLoading: boolean; navigationError?: boolean;
  summaryError: string; activityError: string; recentError: string }>();
const emit = defineEmits<{ refresh: []; period: [days: DashboardPeriodDays] }>();
const search = ref(''), category = ref('all'), chartMode = ref<DashboardChartMode>('bar');
const presence = useWebSocketStore();
const tools = computed(() => props.navigation?.tools || []);
const has = (to: string) => tools.value.some(t => t.to === to);
const categories = [ { key: 'all', label: 'Все инструменты' }, { key: 'people', label: 'Команда' },
  { key: 'access', label: 'Доступ и структура' }, { key: 'content', label: 'Файлы и контент' }, { key: 'control', label: 'Контроль' } ];
function group(tool: NavigationItem) {
  if (['/admin/users', '/online', '/admin/registration-requests'].includes(tool.to)) return 'people';
  if (isAccessStructureTool(tool)) return 'access';
  if (['/admin/files', '/admin/export-settings', '/library/video-settings', '/admin/news'].includes(tool.to)) return 'content';
  return 'control';
}
const visibleCategories = computed(() => categories.filter(c => c.key === 'all' || tools.value.some(t => group(t) === c.key)));
watch(visibleCategories, list => { if(!list.some(item=>item.key===category.value)) category.value='all'; });
const filtered = computed(() => tools.value.filter(tool => (category.value === 'all' || group(tool) === category.value)
  && `${tool.label} ${tool.description || ''}`.toLocaleLowerCase('ru').includes(search.value.trim().toLocaleLowerCase('ru'))));
const primary = computed(() => tools.value.find(t => t.to === '/admin/users') || tools.value[0]);
const n = (value: number | undefined | null) => value == null ? '—' : new Intl.NumberFormat('ru-RU').format(value);
const fmtDate = (value: string) => new Intl.DateTimeFormat('ru-RU', {timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(value));
const stamp = computed(() => props.summary?.updatedAt ? fmtDate(props.summary.updatedAt) : null);
// Use the same live presence store as /online. Offline counts cannot be
// inferred from total accounts: there are disabled and external accounts.
const online = computed(() => presence.isConnected ? presence.users.filter(u=>u.status==='online').length : null);
const away = computed(() => presence.isConnected ? presence.users.filter(u=>u.status==='away').length : null);
const connected = computed(() => presence.isConnected ? presence.users.length : null);
const metrics = computed(() => {
  const items: {label:string;icon:string;tone:string;value:number|null|undefined;detail:string;to:string}[] = [];
  if (has('/admin/users')) items.push({ label: 'Пользователи', icon: 'lucide:users-round', tone: 'green', value: props.summary?.users?.total,
    detail: props.summary?.users ? `${n(props.summary.users.active)} активных учётных записей` : 'Учётные записи Space', to: '/admin/users' });
  if (has('/admin/structure?tab=groups')) items.push({ label: 'Группы Space', icon: 'lucide:layers-3', tone: 'cyan', value: props.summary?.structure?.groups,
    detail: props.summary?.structure ? `${n(props.summary.structure.activeGroups)} активных групп` : 'Структура и состав', to: '/admin/structure?tab=groups' });
  if (has('/admin/registration-requests')) items.push({label:'Заявки на доступ',icon:'lucide:inbox',tone:'amber',value:props.summary?.requests?.pending,
    detail:props.summary?.requests?.pending===0?'Нет заявок на рассмотрении':'Ожидают рассмотрения',to:'/admin/registration-requests'});
  if (has('/online')) items.push({label:'Сейчас в Space',icon:'lucide:radio',tone:'cyan',value:connected.value,
    detail:connected.value===null?'Нет данных присутствия':`${n(online.value)} в сети · ${n(away.value)} отошли`,to:'/online'});
  if (!items.length) items.push({ label: 'Инструменты', icon: 'lucide:layout-grid', tone: 'purple', value: tools.value.length, detail: 'Доступно вашей учётной записи', to: '#admin-tools' });
  return items;
});
const states = computed(() => props.summary?.users ? [
  { label: 'Активны', value: props.summary.users.active, tone: 'green' },
  { label: 'Ожидают активации', value: props.summary.users.pending, tone: 'amber' },
  { label: 'Заблокированы', value: props.summary.users.blocked, tone: 'red' },
  { label: 'Отключены', value: props.summary.users.disabled, tone: 'muted' },
] : []);
const activePercent = computed(() => props.summary?.users?.total ? Math.round(props.summary.users.active / props.summary.users.total * 100) : 0);
const donut = computed(() => ({ background: `conic-gradient(var(--ad-primary) ${activePercent.value}%, var(--ad-track) 0)` }));
const periodCaption = computed(() => props.activity?.period ? `${props.activity.period.firstDay} — ${props.activity.period.lastDay} · МСК` : `Последние ${props.days} дней · МСК`);
const incomplete = computed(() => !!props.activity && (!props.activity.health.enabled || !!props.activity.health.dropped || !!props.activity.health.lastErrorAt || (props.activity.health.retentionDays ?? 999) < props.days));
const hasRecent = computed(() => has('/admin/audit-log'));
const showHealth = computed(() => has('/online') || has('/admin/statistics'));
const actionLabels:Record<string,string> = { CREATE:'Создание',UPDATE:'Изменение',DELETE:'Удаление',VIEW:'Просмотр',LOGIN:'Вход',LOGOUT:'Выход',EXPORT:'Экспорт',MAIL:'Почтовое уведомление',TEMPLATE_SHARE:'Доступ к шаблону',TEMPLATE_DELETE:'Удаление шаблона',SUBMIT:'Отправка ответа' };
const entityLabels:Record<string,string> = { User:'пользователь',SpaceGroup:'группа Space',SpaceSurvey:'опрос',SpaceNewsPost:'новость',ChatConversation:'переписка',AccessResource:'ресурс доступа',WorkTask:'задача' };
function reset() { search.value = ''; category.value = 'all'; }
</script>
<template>
  <section class="admin-dashboard ad-compact" :aria-busy="loading">
    <div class="ad-container adc-container">
      <div v-if="navigationError" class="ad-alert" role="alert">Не удалось загрузить инструменты. <button class="ad-refresh" :disabled="loading" @click="emit('refresh')">Повторить</button></div>
      <p v-if="summaryError" class="ad-alert" role="alert">{{summaryError}}</p>
      <template v-if="navigation && tools.length && !navigationError">
        <div class="adc-top">
          <header class="ad-card adc-welcome">
            <div class="adc-heading"><h1>Центр администрирования</h1><button class="ad-refresh" :disabled="loading" @click="emit('refresh')"><Icon name="lucide:refresh-cw" :class="{'ad-spinning':loading}"/><span>Обновить</span></button></div>
            <p>Все инструменты управления Space в одном рабочем пространстве.</p>
            <div class="adc-quick-links"><NuxtLink v-if="primary" class="ad-soft-button" :to="primary.to">{{ primary.to === '/admin/users' ? 'Управление пользователями' : primary.label }} <Icon name="lucide:arrow-right"/></NuxtLink><NuxtLink v-if="has('/admin/statistics')" to="/admin/statistics" class="ad-text-link"><Icon name="lucide:chart-no-axes-combined"/> Отчёты и аналитика</NuxtLink></div>
          </header>
          <div class="adc-metrics">
            <NuxtLink v-for="metric in metrics" :key="metric.to" :to="metric.to" class="ad-card adc-metric">
              <div class="adc-metric-head"><span class="ad-icon-box" :data-tone="metric.tone"><Icon :name="metric.icon"/></span><span>{{metric.label}}</span><Icon name="lucide:arrow-up-right" class="adc-arrow"/></div>
              <strong>{{n(metric.value)}}</strong><small>{{metric.detail}}</small>
            </NuxtLink>
          </div>
        </div>

        <div v-if="has('/admin/statistics') || has('/online') || has('/admin/users')" class="adc-middle" :class="{'adc-with-chart':has('/admin/statistics'),'adc-two-sides':has('/online')&&has('/admin/users'),'adc-one-side':has('/online')!==has('/admin/users')}">
          <article v-if="has('/admin/statistics')" class="ad-card adc-activity">
            <header class="adc-card-heading"><div><h2>Активность Space</h2><p>{{periodCaption}}</p></div>
              <div class="adc-switches">
                <div class="adc-toggle" role="group" aria-label="Период диаграммы"><button type="button" :aria-pressed="days===7" @click="emit('period',7)">Неделя</button><button type="button" :aria-pressed="days===30" @click="emit('period',30)">Месяц</button></div>
                <div class="adc-toggle" role="group" aria-label="Тип диаграммы"><button type="button" :aria-pressed="chartMode==='bar'" title="Столбчатая диаграмма" aria-label="Столбчатая диаграмма" @click="chartMode='bar'"><Icon name="lucide:chart-column"/></button><button type="button" :aria-pressed="chartMode==='line'" title="Линейная диаграмма" aria-label="Линейная диаграмма" @click="chartMode='line'"><Icon name="lucide:chart-no-axes-combined"/></button></div>
                <NuxtLink class="ad-text-link" to="/admin/statistics" title="Подробная статистика" aria-label="Подробная статистика"><Icon name="lucide:arrow-up-right"/></NuxtLink>
              </div>
            </header>
            <p v-if="activityError" class="adc-message adc-error" role="alert">{{activityError}}</p>
            <div v-else-if="activity && activity.period?.days===days" class="adc-activity-body">
              <div class="adc-chart-panel"><div class="ad-chart-legend"><i></i> События сотрудников</div><AdminActivityChart :daily="activity.daily" :mode="chartMode"/></div>
              <aside class="adc-summary"><span>Всего событий</span><strong>{{n(activity.summary.events)}}</strong><div><Icon name="lucide:users"/><b>{{n(activity.summary.users)}}</b><span>сотрудников</span></div><div><Icon name="lucide:log-in"/><b>{{n(activity.summary.logins)}}</b><span>входов</span></div><NuxtLink to="/admin/statistics" class="ad-text-link">Подробный отчёт <Icon name="lucide:arrow-right"/></NuxtLink></aside>
            </div>
            <div v-else class="adc-chart-placeholder" role="status">{{activityLoading?'Загружаем статистику…':'Данные ещё не загружены'}}</div>
            <p class="adc-footnote">Действия владельца статистики исключены. Сегодня — неполный день.<span v-if="incomplete"> Сбор или срок хранения данных ограничен; показатели могут быть неполными.</span><span v-if="activity?.health.retentionDays && activity.health.retentionDays<days"> Хранение: {{activity.health.retentionDays}} дней.</span></p>
          </article>
          <article v-if="has('/online')" class="ad-card adc-presence">
            <header class="adc-card-heading"><div><h2>Кто сейчас в Space?</h2><p>Текущий статус присутствия</p></div><span class="ad-icon-box" data-tone="cyan"><Icon name="lucide:radio"/></span></header>
            <div class="adc-presence-content"><template v-if="presence.isConnected"><div class="adc-presence-total"><strong>{{n(connected)}}</strong><span>подключено</span></div><ul class="adc-list"><li><span><i data-tone="green"></i>В сети</span><b>{{n(online)}}</b></li><li><span><i data-tone="amber"></i>Отошли</span><b>{{n(away)}}</b></li></ul></template><p v-else class="adc-message" role="status">Нет соединения с сервисом присутствия.</p><NuxtLink to="/online" class="ad-text-link">Пользователи онлайн <Icon name="lucide:arrow-right"/></NuxtLink></div>
          </article>
          <article v-if="has('/admin/users')" class="ad-card adc-accounts">
            <header class="adc-card-heading"><div><h2>Учётные записи</h2><p>Состояние пользователей</p></div></header>
            <template v-if="summary?.users"><div class="adc-accounts-body"><div class="ad-donut" :style="donut" role="img" :aria-label="`Активны ${summary.users.active} из ${summary.users.total} учётных записей`"><div><strong>{{activePercent}}%</strong><span>активных</span></div></div><ul class="adc-list"><li v-for="state in states" :key="state.label"><span><i :data-tone="state.tone"></i>{{state.label}}</span><b>{{n(state.value)}}</b></li></ul></div><div class="adc-accounts-total"><span>Всего учётных записей</span><b>{{n(summary.users.total)}}</b></div><NuxtLink to="/admin/users" class="ad-text-link adc-account-link">Все пользователи <Icon name="lucide:arrow-right"/></NuxtLink></template>
            <p v-else class="adc-message" role="status">{{loading?'Загрузка…':'Сводка недоступна'}}</p>
          </article>
        </div>
        <div class="adc-bottom" :class="{'adc-with-aside':hasRecent||showHealth}">
          <section id="admin-tools" class="ad-card adc-tools">
            <header class="adc-card-heading"><div class="adc-tools-heading"><h2>Инструменты управления</h2><span>{{tools.length}} доступных разделов</span></div><label class="ad-search"><Icon name="lucide:search"/><input v-model="search" type="search" placeholder="Найти инструмент" aria-label="Найти инструмент"/></label></header>
            <nav class="ad-filter-tabs" aria-label="Категории инструментов"><button v-for="item in visibleCategories" :key="item.key" :aria-pressed="category===item.key" @click="category=item.key">{{item.label}}</button></nav>
            <div class="adc-tools-grid"><NuxtLink v-for="tool in filtered" :key="tool.to" :to="tool.to" :title="tool.description || tool.label" class="ad-tool"><span class="ad-icon-box" :data-tone="group(tool)==='people'?'cyan':group(tool)==='access'?'purple':group(tool)==='content'?'amber':'green'"><Icon :name="tool.icon || 'lucide:layout-grid'"/></span><div><h3>{{tool.label}}</h3><p>{{tool.description}}</p></div><Icon name="lucide:chevron-right" class="ad-tool-chevron"/></NuxtLink></div>
            <div v-if="!filtered.length" class="adc-message"><strong>Инструменты не найдены</strong> <button class="ad-soft-button" @click="reset">Сбросить фильтр</button></div>
          </section>
          <aside v-if="hasRecent||showHealth" class="adc-side">
            <article v-if="showHealth" class="ad-card adc-health">
              <header class="adc-card-heading"><h2>Состояние сервисов</h2></header>
              <ul class="adc-list"><li v-if="has('/online')"><span><i :data-tone="presence.isConnected?'green':'muted'"></i>Присутствие / WebSocket</span><b>{{presence.isConnected?'Подключено':'Нет связи'}}</b></li><li v-if="has('/admin/statistics')"><span><i :data-tone="activity?.health.enabled&&!incomplete?'green':'muted'"></i>Сбор статистики</span><b>{{activity?(!activity.health.enabled?'Отключён':incomplete?'Есть ограничения':'Включён'):'Нет данных'}}</b></li></ul>
              <p class="adc-footnote">Показаны только проверяемые сейчас параметры.</p>
            </article>
            <article v-if="hasRecent" class="ad-card adc-recent">
              <header class="adc-card-heading"><h2>Последние события</h2><NuxtLink to="/admin/audit-log" class="ad-text-link">Журнал <Icon name="lucide:arrow-right"/></NuxtLink></header>
              <p v-if="recentError" class="adc-message adc-error" role="alert">{{recentError}}</p>
              <ul v-else-if="recent?.length" class="adc-events"><li v-for="event in recent" :key="event.id"><span class="ad-icon-box" :data-tone="event.result==='DENIED'||event.result==='ERROR'?'red':'purple'"><Icon name="lucide:history"/></span><div><strong>{{actionLabels[event.action]||event.action}}{{event.entityType?' · '+(entityLabels[event.entityType]||event.entityType):''}}</strong><small>{{event.actor?.name||'Системное событие'}}<span v-if="event.result==='DENIED'"> · отказ</span></small><time :datetime="event.timestamp">{{fmtDate(event.timestamp)}} МСК</time></div></li></ul>
              <p v-else class="adc-message" role="status">{{recentLoading?'Загружаем события…':recent?'Нет событий':'Журнал недоступен'}}</p>
            </article>
          </aside>
        </div>
        <footer class="adc-page-foot"><span>Автодор-Инжиниринг · Space</span><span v-if="stamp">Обновлено {{stamp}} · МСК</span></footer>
      </template>
      <div v-else-if="loading && !navigationError" class="adc-message" role="status">Загружаем центр администрирования…</div>
      <div v-else-if="navigation && !navigationError" class="ad-card adc-message"><h2>Нет доступных инструментов</h2><p>Назначения доступа определяют, какие разделы вы видите.</p></div>
    </div>
  </section>
</template>
<style src="~/assets/css/admin-dashboard.css"></style>
<style src="~/assets/css/admin-dashboard-compact.css"></style>
