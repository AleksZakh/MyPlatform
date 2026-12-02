/** Shared catalogue; values stored in the existing user preference JSON. */
export const HOME_BACKGROUND_IDS = ['blueprint', 'campus', 'corporate', 'infrastructure', 'laboratory'] as const;
export type HomeBackgroundId = typeof HOME_BACKGROUND_IDS[number];
export const HOME_BACKGROUND_INTERVALS = [10, 30, 60, 120] as const;
export type HomeBackgroundInterval = typeof HOME_BACKGROUND_INTERVALS[number];
export type HomeBackgroundOrder = 'sequential' | 'random';
export type HomeBackgroundAnimation = 'system' | 'on' | 'off';
export interface HomeBackgroundSettings {
  enabled: boolean;
  intervalSeconds: HomeBackgroundInterval;
  order: HomeBackgroundOrder;
  fixedSlide: HomeBackgroundId;
  animation: HomeBackgroundAnimation;
  zoom: boolean;
}
export const HOME_BACKGROUND_SLIDES = [
  { id: 'blueprint', label: 'Инженерный чертёж', src: '/images/home-slideshow/slide-blueprint.webp', position: 'right center' },
  { id: 'campus', label: 'Корпоративный кампус', src: '/images/home-slideshow/slide-campus.webp', position: 'center center' },
  { id: 'corporate', label: 'Корпоративный фон', src: '/images/home-slideshow/slide-corporate.webp', position: 'center center' },
  { id: 'infrastructure', label: 'Дорожная инфраструктура', src: '/images/home-slideshow/slide-infrastructure.webp', position: 'center center' },
  { id: 'laboratory', label: 'Лаборатория, мост и тахеометр', src: '/images/home-slideshow/slide-laboratory.webp?v=20261202-lab-tripod', position: 'center center' },
] as const satisfies ReadonlyArray<{ id: HomeBackgroundId; label: string; src: string; position: string }>;

export function defaultHomeBackground(): HomeBackgroundSettings {
  return { enabled: true, intervalSeconds: 30, order: 'sequential', fixedSlide: 'blueprint', animation: 'system', zoom: false };
}
export function homeBackgroundIndex(id: HomeBackgroundId): number {
  return Math.max(0, HOME_BACKGROUND_SLIDES.findIndex(slide => slide.id === id));
}
export function animateHomeBackground(mode: HomeBackgroundAnimation, reducedMotion: boolean): boolean {
  return mode === 'on' || (mode === 'system' && !reducedMotion);
}
export function rotateHomeBackground(settings: HomeBackgroundSettings, highContrast: boolean, hidden: boolean): boolean {
  return settings.enabled && !highContrast && !hidden && HOME_BACKGROUND_SLIDES.length > 1;
}
/** Sequential order, or a random choice without an immediate repetition. */
export function nextHomeBackgroundIndex(current: number, count: number, order: HomeBackgroundOrder, random = Math.random): number {
  if (count <= 1) return 0;
  const index = ((current % count) + count) % count;
  if (order === 'sequential') return (index + 1) % count;
  const candidate = Math.min(count - 2, Math.max(0, Math.floor(random() * (count - 1))));
  return candidate >= index ? candidate + 1 : candidate;
}
