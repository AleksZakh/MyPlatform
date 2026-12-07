export interface AdminDashboardSummary {
  users: { total: number; active: number; pending: number; blocked: number; disabled: number } | null;
  structure: { groups: number; activeGroups: number; departments: number } | null;
  requests: { pending: number } | null;
  updatedAt: string;
}
export interface AdminDashboardActivity {
  summary: { events: number; users: number; logins: number; denied?: number };
  daily: { day: string; events: number; users: number }[];
  health: { enabled: boolean; dropped: number; lastErrorAt: string | null; retentionDays?: number };
  period?: { days: DashboardPeriodDays; firstDay: string; lastDay: string };
}

export type DashboardPeriodDays = 7 | 30;
export type DashboardChartMode = 'bar' | 'line';
export type DashboardActivityDay = AdminDashboardActivity['daily'][number];
export interface DashboardRecentEvent {
  id: number;
  timestamp: string;
  action: string;
  entityType: string | null;
  result: string | null;
  actor?: { name: string | null };
}
