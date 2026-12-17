// Only these currently known placeholder routes may create events.
// Register a future placeholder here when creating its page wrapper.
import { BOARD_SIZES, secondsForSize, formatTime } from '../../app/lib/coming-soon/pairs.mjs';

export const SECTIONS = Object.freeze({
  '/departments/hr': 'Отдел кадров',
  '/departments/hr/documents': 'Отдел кадров — Заказать справку',
  '/departments/hr/vacancies': 'Отдел кадров — Вакансии',
  '/departments/it': 'Отдел информационных технологий (ОИТ)',
  '/departments/it/ticket': 'ОИТ — Техническая поддержка',
  '/departments/it/wiki': 'ОИТ — База знаний',
  '/departments/diagnostic/gis': 'Диагностика — ГИС',
  '/departments/diagnostic/aisisso': 'Диагностика — АИС ИССО',
  '/departments/lab/sampling': 'Лабораторный контроль — Отбор проб',
  '/departments/lab/testprotocol': 'Лабораторный контроль — Протокол испытаний',
});
const LEVELS = Object.freeze({2:'Разминка',4:'Лёгкий',6:'Средний',8:'Сложный',10:'Эксперт'});

// Never accept actor, timestamp, arbitrary text, action or result from the browser.
export function buildComingSoonAudit(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { kind, path, size } = body;
  if (kind !== 'visit' && kind !== 'game_start') return null;
  if (typeof path !== 'string' || !Object.hasOwn(SECTIONS, path)) return null;
  const keys = Object.keys(body);
  if (kind === 'visit' ? keys.length !== 2 || keys.some(k => k !== 'kind' && k !== 'path')
    : keys.length !== 3 || keys.some(k => k !== 'kind' && k !== 'path' && k !== 'size')) return null;
  if (kind === 'game_start' && !BOARD_SIZES.includes(size)) return null;
  const section = SECTIONS[path];
  const common = { category:'SYSTEM', result:'SUCCESS', resourceKey:'system.coming-soon' };
  if (kind === 'visit') return {
    path,
    audit: { ...common, action:'PLACEHOLDER_VIEW',
      note:`Открытие страницы-заглушки: ${section} (${path})`,
      afterData:{ path, section } },
  };
  const seconds = secondsForSize(size);
  const difficulty = LEVELS[size];
  const pairs = size * size / 2;
  return { path, audit: { ...common, action:'GAME_START',
    note:`Запуск игры «Пары»: ${section} (${path}); ${difficulty}, ${size}×${size}, ${pairs} пар, ${formatTime(seconds)}`,
    afterData:{ path, section, game:'pairs', size, pairs, difficulty, timeLimitSeconds:seconds } },
  };
}
