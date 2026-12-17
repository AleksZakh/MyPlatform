// Other department metadata is unchanged; ULK has a dedicated short-lived AD group snapshot.
import { defineEventHandler } from 'h3';
import { adCache } from '../utils/adCache';
import { resolveDepartmentManager, resolveOintoDirectory, resolveItDirectory } from '../utils/department-manager';
import { resolveLabDirectory } from '../services/lab-department-directory.service';
import { REVIEWED_DOCUMENTS_TITLE, REVIEWED_DOCUMENTS_TAB } from '../../shared/lab-reviewed-documents/catalog';
import { OINTO_TITLE, OINTO_PATH, OINTO_SECTIONS } from '../../shared/ointo';
export default defineEventHandler(async event => {
  const [cachedUsers, lab] = await Promise.all([adCache.getUsers(), resolveLabDirectory(event)]);
  const uptsManager = resolveDepartmentManager(cachedUsers, 'Евгений Миронычев');
  const ointo = resolveOintoDirectory(cachedUsers);
  const technology = resolveItDirectory(cachedUsers);
  return [
    {
      id: 'hr',
      name: 'Отдел кадров (HR)',
      slug: '/departments/hr',
      icon: 'streamline-freehand-color:job-choose-candidate', // Иконка из коллекции Heroicons (встроена в Nuxt UI)
      manager: { name: 'Татьяна Колозина', avatar: '' },
      employeeCount: 12,
      quickLinks: [
        { label: 'Заказать справку', url: '/departments/hr/documents' },
        { label: 'Вакансии', url: '/departments/hr/vacancies' },
      ],
    },
    {
      id: 'it',
      name: 'Отдел информационных технологий (ОИТ)',
      slug: '/departments/it',
      icon: 'streamline-freehand-color:desktop-computer-pc',
      manager: technology.manager,
      employeeCount: technology.employeeCount,
      quickLinks: [
        { label: 'Техподдержка', url: '/departments/it/ticket' },
        { label: 'База знаний', url: '/departments/it/wiki' },
      ],
    },
    {
      id: 'diagnostic',
      name: 'Диагностика',
      slug: '/departments/diagnostic',
      icon: 'streamline-freehand-color:analytics-graph-bar-horizontal',
      manager: { name: 'Леонид Шамраев', avatar: '' },
      employeeCount: 50,
      quickLinks: [
        { label: 'ГИС', url: '/departments/diagnostic/gis' },
        { label: 'АИС ИССО', url: '/departments/diagnostic/aisisso' },
      ],
    },
    {
      id: 'labcontrol',
      name: 'Лабораторный контроль (УЛК)',
      slug: '/departments/lab',
      icon: 'streamline-freehand-color:amusement-park-strength-meter',
      manager: lab.manager,
      employeeCount: lab.employeeCount,
      quickLinks: [
        { label: 'Реестр вх.контроля', url: '/departments/lab?module=incomingInspection' },
        { label: REVIEWED_DOCUMENTS_TITLE, url: `/departments/lab?module=${REVIEWED_DOCUMENTS_TAB}` },
        { label: 'Справочник УЛК', url: '/departments/lab?module=handbook' },
      ],
    },
    {
      id: 'upts',
      name: 'Подготовка территории (УПТС)',
      slug: '/departments/upts',
      icon: 'i-lucide-map-pinned',
      manager: uptsManager,
      employeeCount: null,
      quickLinks: [
        { label: 'Управление проектами', url: '/departments/upts' },
      ],
    },
    {
      id: 'ointo',
      name: OINTO_TITLE,
      slug: OINTO_PATH,
      icon: 'streamline-freehand-color:settings-hammer',
      manager: ointo.manager,
      employeeCount: ointo.employeeCount,
      quickLinks: OINTO_SECTIONS.map(section => ({
        label: section.label,
        url: `${OINTO_PATH}?module=${section.key}`,
      })),
    },
    //streamline-freehand-color:amusement-park-strength-meter
  ];
});
