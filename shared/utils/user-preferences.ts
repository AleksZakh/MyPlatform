import { z } from 'zod';
import { SPACE_PALETTE_IDS } from './space-palettes';
// SPACE_ERGONOMICS_V1
const paletteSchema = z.enum(SPACE_PALETTE_IDS);
// SPACE_GLASS_V1
const glassStyleSchema = z.enum(['solid', 'frosted', 'deep']);
// SPACE_ERGONOMICS_STAGE7_V1
const glassTransparencySchema = z.number().int().min(0).max(25).nullable();
const glassBlurSchema = z.number().int().min(0).max(24).nullable();
import { homeBackgroundSchema } from './home-background-schema';
// SPACE_HOME_BACKGROUND_SETTINGS_V1
const recentNames = z.array(z.string().min(1)).max(50);
const labRecentSchema = z.object({
  plp: recentNames.optional(), object: recentNames.optional(), location: recentNames.optional(),
  material: recentNames.optional(), manufacturer: recentNames.optional(), inspector: recentNames.optional(),
}).strict();
export const displaySchema = z.object({
  theme: z.enum(['system', 'light', 'dark']).default('system'),
  contrast: z.enum(['normal', 'high']).default('normal'),
  textSize: z.enum(['normal', 'large', 'largest']).default('normal'),
  density: z.enum(['compact', 'comfortable']).default('compact'),
  expandedForms: z.boolean().default(false),
  palette: paletteSchema.default('classic'),
  glassStyle: glassStyleSchema.default('frosted'),
  glassTransparency: glassTransparencySchema.default(null),
  glassBlur: glassBlurSchema.default(null),
  // SPACE_NEWS_V1
  showHomeNews: z.boolean().default(true),
  homeBackground: homeBackgroundSchema.default(() => homeBackgroundSchema.parse({})),
}).strict();
export const notificationsSchema = z.object({
  information: z.boolean().default(true), success: z.boolean().default(true),
  chatPopup: z.boolean().default(true), chatSound: z.boolean().default(false),
  emailNotifications: z.boolean().default(true),
  oitoLoanBell: z.boolean().default(true), oitoBell: z.boolean().default(true), oitoEmail: z.boolean().default(true),
}).strict();
// SPACE_AUTOMATIC_EMAIL_PREFERENCES_V1: PATCH must not silently enable email for older clients.
const notificationPatchSchema = z.object({
  information: z.boolean().optional(), success: z.boolean().optional(),
  chatPopup: z.boolean().optional(), chatSound: z.boolean().optional(),
  emailNotifications: z.boolean().optional(),
  oitoLoanBell: z.boolean().optional(), oitoBell: z.boolean().optional(), oitoEmail: z.boolean().optional(),
}).strict();
const ids = z.array(z.string().min(1).max(120)).max(100);
export const tableSchema = z.object({ visibleColumns: ids.min(1), columnOrder: ids }).strict().nullable();
export const preferencesSchema = z.object({
  display: displaySchema.default(() => displaySchema.parse({})), notifications: notificationsSchema.default(() => notificationsSchema.parse({})),
  labTable: tableSchema.default(null),
  labRecent: labRecentSchema.default(() => ({})),
}).strict();
export const preferencesPatchSchema = z.object({ display: displaySchema.extend({ homeBackground: homeBackgroundSchema.optional(), palette: paletteSchema.optional(), glassStyle: glassStyleSchema.optional(), glassTransparency: glassTransparencySchema.optional(), glassBlur: glassBlurSchema.optional(), showHomeNews: z.boolean().optional() }).optional(), notifications: notificationPatchSchema.optional(), labTable: tableSchema.optional() }).strict().refine(v => Object.keys(v).length > 0);
export type UserPreferences = z.infer<typeof preferencesSchema>;
export function defaultPreferences(): UserPreferences { return preferencesSchema.parse({}); }
export function normalizePreferences(value: unknown): UserPreferences {
  const result = preferencesSchema.safeParse(value);
  if (result.success) return result.data;
  const defaults = defaultPreferences();
  // A malformed unrelated setting must never restore automatic mail or reminders.
  const raw = (value as { notifications?: Record<string, unknown> } | null)?.notifications;
  for (const key of ['emailNotifications', 'oitoBell', 'oitoEmail', 'oitoLoanBell'] as const) {
    if (raw?.[key] === false) defaults.notifications[key] = false;
  }
  return defaults;
}
export function allowNotification(settings: Pick<UserPreferences['notifications'], 'success' | 'information'>, color?: string) {
  if (color === 'error' || color === 'warning') return true;
  return color === 'success' ? settings.success : settings.information;
}

/** Keep saved background settings when an older client omits the new field. */
export function mergePreferencesPatch(current: UserPreferences, patch: z.infer<typeof preferencesPatchSchema>): UserPreferences {
  return {
    ...current,
    ...patch,
    notifications: patch.notifications ? { ...current.notifications, ...patch.notifications } : current.notifications,
    display: patch.display
      ? { ...patch.display, homeBackground: patch.display.homeBackground ?? current.display.homeBackground, palette: patch.display.palette ?? current.display.palette, glassStyle: patch.display.glassStyle ?? current.display.glassStyle, glassTransparency: patch.display.glassTransparency !== undefined ? patch.display.glassTransparency : current.display.glassTransparency, glassBlur: patch.display.glassBlur !== undefined ? patch.display.glassBlur : current.display.glassBlur, showHomeNews: patch.display.showHomeNews ?? current.display.showHomeNews }
      : current.display,
  };
}
