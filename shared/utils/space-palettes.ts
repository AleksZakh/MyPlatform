/** Palette is independent of light/dark/system and high contrast. */
export const SPACE_PALETTE_IDS = ['classic', 'engineering', 'comfort', 'graphite', 'concentration'] as const;
export type SpacePalette = typeof SPACE_PALETTE_IDS[number];
export const SPACE_PALETTES: ReadonlyArray<{ id: SpacePalette; label: string; description: string }> = [
  { id: 'classic', label: 'Space — классическая', description: 'Текущий утверждённый дизайн портала.' },
  { id: 'engineering', label: 'Инженерная', description: 'Холодные серо-голубые поверхности и синие акценты.' },
  { id: 'comfort', label: 'Комфорт', description: 'Мягкие тёплые нейтральные поверхности и приглушённые акценты.' },
  { id: 'graphite', label: 'Графит', description: 'Нейтральные серые поверхности и сдержанные акценты.' },
  { id: 'concentration', label: 'Концентрация', description: 'Минимальная насыщенность рабочих поверхностей; статусы сохраняют цвета.' },
];
