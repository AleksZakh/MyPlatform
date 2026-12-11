export const dictionaryKinds = ['contracts', 'counterparties', 'layers', 'types'] as const;
export type DictionaryKind = typeof dictionaryKinds[number];
export function isDictionaryKind(value: unknown): value is DictionaryKind {
  return typeof value === 'string' && (dictionaryKinds as readonly string[]).includes(value);
}
export function normalizeDictionaryText(value: string): string {
  const text = value.normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/gu, ' ').trim();
  let open = false;
  let output = '';
  for (const char of text) {
    if (char === '«' || char === '»' || char === '"' || char === '“' || char === '”' || char === '„') {
      if ((char === '«' || char === '„') && open || char === '»' && !open) throw new Error('Непарные кавычки.');
      output += open ? '»' : '«'; open = !open;
    } else output += char;
  }
  if (open) throw new Error('Непарные кавычки.');
  return output;
}
export type DictionaryRow = {id:number; name?:string; number?:string; title?:string|null; code?:string; isActive:boolean; isSupplier?:boolean; isContractor?:boolean; manufacturerId?:number|null};
