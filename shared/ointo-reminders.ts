export type NoticeItem={id:number; due:string; name:string; type:string; code:string}
export type PersonalNotice={id:string;day:string;unread:boolean;items:NoticeItem[]}
export type ReminderPreview={
  day:string; mode:'preview'|'pilot'|'live'; offsets:number[]; hour:number; mail:boolean; smtp:boolean
  scope:string; extra:number; due:number; missing:number; past:number; unverified:number; excluded:number
  people:{name:string;count:number;status:string;mail:string;bell:boolean;example:string}[]
}
export const states:Record<string,string>={
  PENDING:'В очереди',SENDING:'Отправляется',SENT:'Принято SMTP',UNKNOWN:'Доставка не подтверждена',
  REJECTED:'Отклонено SMTP',DISABLED:'Почта выключена',OPT_OUT:'Отключено в профиле',
  NO_ADDRESS:'Нет адреса',CANCELLED:'Данные изменились',EXPIRED:'Окно закрыто',NOT_CONFIGURED:'Проверьте SMTP и адрес портала',
  READY:'Готово',DENIED:'Нет доступа',INACTIVE:'Нет активной учётной записи',UNVERIFIED:'Проверка недоступна',
  MUTED:'Нет доступных каналов',OUTSIDE:'Вне пилота',PLANNED:'В плане',SAVED:'Создано'
}
