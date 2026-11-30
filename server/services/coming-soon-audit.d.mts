export const SECTIONS: Readonly<Record<string, string>>;
export interface ComingSoonAudit {
  path: string;
  audit: {
    category: 'SYSTEM';
    result: 'SUCCESS';
    resourceKey: 'system.coming-soon';
    action: 'PLACEHOLDER_VIEW' | 'GAME_START';
    note: string;
    afterData: { [key: string]: string | number };
  };
}
export function buildComingSoonAudit(body: unknown): ComingSoonAudit | null;
