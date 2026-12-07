import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import type { NavigationData } from '~~/shared/navigation/catalog';
import type { AdminDashboardActivity, AdminDashboardSummary, DashboardPeriodDays, DashboardRecentEvent } from '~~/shared/types/admin-dashboard';

export function useAdminDashboard(navigation: Ref<NavigationData | null | undefined>) {
  const summary = ref<AdminDashboardSummary | null>(null), activity = ref<AdminDashboardActivity | null>(null);
  const recent = ref<DashboardRecentEvent[] | null>(null), days = ref<DashboardPeriodDays>(7);
  const summaryError = ref(''), activityError = ref(''), recentError = ref('');
  const summaryLoading = ref(false), activityLoading = ref(false), recentLoading = ref(false);
  const loading = computed(() => summaryLoading.value || activityLoading.value || recentLoading.value);
  const canSeeStatistics = computed(() => navigation.value?.tools.some(t => t.to === '/admin/statistics') || false);
  const canSeeAudit = computed(() => navigation.value?.tools.some(t => t.to === '/admin/audit-log') || false);
  const { user, loggedIn } = useUserSession();
  const identity = () => loggedIn.value ? user.value?.id : null;
  let sequence = 0, activitySequence = 0, mounted = false;
  let activityController: AbortController | undefined, overviewController: AbortController | undefined;

  async function loadActivity() {
    const ticket = ++activitySequence, uid = identity(), period = days.value;
    activityController?.abort(); activity.value = null; activityError.value = ''; activityLoading.value = false;
    if (!uid || !canSeeStatistics.value) return;
    const controller = new AbortController(); activityController = controller; activityLoading.value = true;
    const current = () => ticket === activitySequence && uid === identity() && period === days.value && canSeeStatistics.value;
    try {
      const value = await $fetch<AdminDashboardActivity>('/api/admin/statistics', { query: { days: period, scope: 'dashboard' }, signal: controller.signal, retry: 0 });
      if (current()) {
        if (value.period?.days !== period || value.daily.length !== period) throw new Error('Dashboard period mismatch');
        activity.value = value;
      }
    } catch {
      if (current() && !controller.signal.aborted) activityError.value = 'Статистика временно недоступна. Попробуйте обновить данные.';
    } finally { if (ticket === activitySequence) activityLoading.value = false; }
  }
  function setDays(value: DashboardPeriodDays) {
    if ((value === 7 || value === 30) && value !== days.value) days.value = value;
  }
  async function load() {
    const ticket = ++sequence, uid = identity();
    overviewController?.abort();
    summary.value = null; recent.value = null; summaryError.value = ''; recentError.value = '';
    summaryLoading.value = false; recentLoading.value = false;
    const activityJob = loadActivity();
    if (!uid || !navigation.value?.tools.length) { await activityJob; return; }
    const controller = new AbortController(); overviewController = controller;
    const current = () => ticket === sequence && uid === identity();
    summaryLoading.value = true;
    recentLoading.value = canSeeAudit.value;
    await Promise.all([
      activityJob,
      $fetch<AdminDashboardSummary>('/api/admin/dashboard', { signal: controller.signal, retry: 0 })
        .then(value => { if (current()) summary.value = value; })
        .catch(() => { if (current() && !controller.signal.aborted) summaryError.value = 'Не удалось загрузить сводку. Инструменты остаются доступны.'; })
        .finally(() => { if (ticket === sequence) summaryLoading.value = false; }),
      canSeeAudit.value ? $fetch<{ data: DashboardRecentEvent[] }>('/api/admin/audit-log', { query: { page: 1, pageSize: 4 }, signal: controller.signal, retry: 0 })
        .then(value => { if (current() && canSeeAudit.value) recent.value = value.data.map(({id,timestamp,action,entityType,result,actor})=>({id,timestamp,action,entityType,result,actor:{name:actor?.name ?? null}})); })
        .catch(() => { if (current() && !controller.signal.aborted) recentError.value = 'Не удалось загрузить последние события.'; })
        .finally(() => { if (ticket === sequence) recentLoading.value = false; }) : Promise.resolve(),
    ]);
  }
  watch(days, () => { if (mounted) void loadActivity(); });
  watch([() => navigation.value?.tools.map(t => t.to).join('|'), identity], () => { if (mounted) void load(); });
  onMounted(() => { mounted = true; void load(); });
  onBeforeUnmount(() => { mounted = false; sequence++; activitySequence++; activityController?.abort(); overviewController?.abort(); });
  return { summary, activity, recent, days, setDays, summaryError, activityError, recentError, loading, activityLoading, recentLoading, canSeeStatistics, load };
}
