/** Old profiles have no explicit opt-out. Only a saved boolean false disables mail.
 * Read the relevant property independently of unrelated profile settings. */
export function automaticEmailEnabled(data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return true;
  const notifications = (data as Record<string, unknown>).notifications;
  if (!notifications || typeof notifications !== 'object' || Array.isArray(notifications)) return true;
  return (notifications as Record<string, unknown>).emailNotifications !== false;
}
