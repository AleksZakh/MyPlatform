<script setup lang="ts">
import { computed } from 'vue';
import type { NavigationData } from '~~/shared/navigation/catalog';
import AdminDashboard from '~/components/admin/AdminDashboard.vue';
import { useAdminDashboard } from '~/composables/useAdminDashboard';
useSeoMeta({ title: 'Space — центр администрирования' });
const { data, error, status, refresh } = await useFetch<NavigationData>('/api/navigation', { key: 'space-navigation' });
const navigation = computed(() => error.value ? null : data.value);
const { summary, activity, recent, days, setDays, summaryError, activityError, recentError, loading, activityLoading, recentLoading, load } = useAdminDashboard(navigation);
async function reload() { await refresh(); if (!error.value) await load(); }
</script>
<template>
  <AdminDashboard :navigation="navigation || null" :summary="summary" :activity="activity" :recent="recent"
    :days="days" :activity-loading="activityLoading" :recent-loading="recentLoading" :recent-error="recentError"
    :loading="loading || status === 'pending'" :navigation-error="!!error"
    :summary-error="summaryError" :activity-error="activityError" @refresh="reload" @period="setDays"/>
</template>
