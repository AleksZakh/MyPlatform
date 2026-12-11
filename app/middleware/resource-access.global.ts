import { pageAccess, hasPageResourceAccess } from '~~/shared/utils/page-access';

export default defineNuxtRouteMiddleware(async to => {
  const rule = pageAccess(to.path, to.query);
  if (!rule) return;
  const headers = import.meta.server ? useRequestHeaders(['cookie']) : undefined;
  try {
    if(to.path.replace(/\/+$/, '')==='/departments/diagnostic' && to.query.module==='library'){
      const {allowed}=await $fetch<{allowed:boolean}>('/api/access/check',{
        query:{resource:'diagnostic.works',action:'VIEW'},headers
      });
      return navigateTo({path:to.path,query:{...to.query,module:allowed?'works':'templates'}},{replace:true});
    }
    const allowed = 'upts' in rule
      ? (await $fetch<{ allowed: boolean }>('/api/upts/access', { headers })).allowed
      : await hasPageResourceAccess(rule, resource => $fetch<{ allowed: boolean }>('/api/access/check', {
          query: { resource, action: rule.action || 'VIEW' }, headers,
        }));
    if (allowed) return;
  } catch (error: any) {
    const status = Number(error?.statusCode || error?.response?.status);
    if (status === 401) return navigateTo({ path: '/login', query: { redirect: to.fullPath } }, { replace: true });
    if (status !== 403) return navigateTo({ path: '/access-denied', query: { reason: 'unavailable', from: to.fullPath } }, { replace: true });
  }
  return navigateTo('/access-denied', { replace: true });
});
