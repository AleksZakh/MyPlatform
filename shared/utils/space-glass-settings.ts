/** User overrides are nullable: null means use the chosen preset. */
export const GLASS_TRANSPARENCY_MAX = 25;
export const GLASS_BLUR_MAX = 24;
export type GlassStyle = 'solid' | 'frosted' | 'deep';
export function resolveGlassSettings(style: GlassStyle, transparency: number | null, blur: number | null) {
  const clamp = (v: number | null, fallback: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : fallback;
  return {
    transparency: style === 'solid' ? 0 : clamp(transparency, style === 'deep' ? 24 : 12, GLASS_TRANSPARENCY_MAX),
    blur: style === 'solid' ? 0 : clamp(blur, style === 'deep' ? 22 : 12, GLASS_BLUR_MAX),
  };
}
