export interface MenuPermission {
  resource:
    string;

  action:
    'VIEW'
    | 'CREATE'
    | 'UPDATE'
    | 'DELETE';
}


export interface MenuItem {
  title:
    string;

  url:
    string;

  icon:
    string;

  tooltip:
    string;

  permission?:
    MenuPermission;
}


export const menuItems: MenuItem[] = [
  { title: 'Опросы', url: '/surveys', icon: 'lucide:chart-no-axes-combined', tooltip: 'Центр проведения опросов' },
  {
    title:
      'Главная',

    url:
      '/',

    icon:
      'streamline-freehand-color:home-chimney-2',

    tooltip:
      'Переход на главную страницу',
  },

  {
    title:
      'Профиль',

    url:
      '/profile',

    icon:
      'streamline-freehand-color:face-id-male-1',

    tooltip:
      'Профиль пользователя',
  },

  {
    title: 'Мои задачи',
    url: '/projects',
    icon: 'streamline-freehand-color:task-list-clipboard-clock',
    tooltip: 'Личные задачи и проекты',
  },

  {
    title:
      'Настройки',

    url:
      '/settings',

    icon:
      'streamline-freehand-color:settings-cog',

    tooltip:
      'Настройки приложения',
  },

  {
    title:
      'Инструменты',

    url:
      '/admin',

    icon:
      'streamline-freehand-color:settings-wrench-double',

    tooltip:
      'Инструменты',

    permission: {
      resource:
        'admin.center',

      action:
        'VIEW',
    },
  },
];