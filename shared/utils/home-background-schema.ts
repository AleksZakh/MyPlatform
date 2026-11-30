import { z } from 'zod';
import { HOME_BACKGROUND_IDS, defaultHomeBackground } from './home-background';

const defaults = defaultHomeBackground();
export const homeBackgroundSchema = z.object({
  enabled: z.boolean().default(defaults.enabled),
  intervalSeconds: z.union([z.literal(10), z.literal(30), z.literal(60), z.literal(120)]).default(defaults.intervalSeconds),
  order: z.enum(['sequential', 'random']).default(defaults.order),
  fixedSlide: z.enum(HOME_BACKGROUND_IDS).default(defaults.fixedSlide),
  animation: z.enum(['system', 'on', 'off']).default(defaults.animation),
  zoom: z.boolean().default(defaults.zoom),
}).strict();
