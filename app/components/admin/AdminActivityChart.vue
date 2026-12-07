<script setup lang="ts">
import { computed } from 'vue';
import type { DashboardActivityDay, DashboardChartMode } from '~~/shared/types/admin-dashboard';
import { dashboardChartPeak, dashboardChartPoints } from '~~/shared/utils/admin-dashboard-period';
const props = defineProps<{ daily: DashboardActivityDay[]; mode: DashboardChartMode }>();
const peak = computed(() => dashboardChartPeak(props.daily));
const points = computed(() => dashboardChartPoints(props.daily, peak.value));
const ticks = computed(() => Array.from({length:5}, (_,i)=>peak.value*(4-i)/4));
function showTick(i: number) { return props.daily.length <= 7 || i === 0 || i === props.daily.length - 1 || (i+1)%5===0 && i < props.daily.length-3; }
</script>
<template>
  <div v-if="daily.length" class="adc-chart" :class="{'adc-month':daily.length>7}">
    <div class="adc-chart-body" role="group" :aria-label="`Активность Space: ${mode==='bar'?'столбчатая':'линейная'} диаграмма за ${daily.length} дней`">
      <div class="adc-scale" aria-hidden="true"><span v-for="tick in ticks" :key="tick">{{ tick }}</span></div>
      <div class="adc-series">
        <div class="adc-plot">
          <div class="adc-grid-lines" aria-hidden="true"><i v-for="tick in ticks" :key="tick"></i></div>
          <svg v-if="mode==='line'" class="adc-line" viewBox="0 0 1000 160" preserveAspectRatio="none" aria-hidden="true">
            <polyline :points="points" fill="none" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <div v-for="(day,i) in daily" :key="day.day" class="adc-day" :class="{'adc-first':i<Math.ceil(daily.length/4),'adc-last':i>=daily.length-Math.ceil(daily.length/4)}" tabindex="0" :aria-label="`${day.day}: ${day.events} событий, сотрудников: ${day.users}`">
            <div v-if="mode==='bar'" class="adc-bar" :style="{height:`${day.events/peak*100}%`}" aria-hidden="true"></div>
            <span v-else class="adc-point" :style="{bottom:`${day.events/peak*100}%`}" aria-hidden="true"></span>
            <span class="adc-tooltip" aria-hidden="true">{{ day.day }}<br>{{ day.events }} событий · {{ day.users }} сотр.</span>
          </div>
        </div>
        <div class="adc-labels" aria-hidden="true"><div v-for="(day,i) in daily" :key="day.day"><span v-if="showTick(i)" :class="{'adc-secondary-tick': daily.length>7 && i>0 && i<daily.length-1 && (i+1)%10!==0}">{{day.day.slice(0,5)}}</span></div></div>
      </div>
    </div>
    <details class="ad-chart-details"><summary>Данные графика</summary><div class="adc-data-table"><table><thead><tr><th>Дата</th><th>События</th><th>Сотрудники</th></tr></thead><tbody><tr v-for="day in daily" :key="day.day"><td>{{day.day}}</td><td>{{day.events}}</td><td>{{day.users}}</td></tr></tbody></table></div></details>
  </div>
  <p v-else class="adc-empty">Нет данных за выбранный период.</p>
</template>
