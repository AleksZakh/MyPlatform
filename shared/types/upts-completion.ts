export type CompletionRequirement = {
 key: string; label: string; field?: 'resultText'|'kuvdEntries'|'textValues';
 documents?: string[]; documentDate?: boolean; combination?: 'ALL'|'ANY';
};
export type CompletionPolicy = {
 version: 1; mode: 'ALL'|'ANY'; requirements: CompletionRequirement[];
 targetStatus: 'DONE'|'REVIEW'; reviewerId: number|null; reviewerName?: string;
};
