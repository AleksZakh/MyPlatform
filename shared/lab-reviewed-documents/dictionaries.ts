export const dictionaryKinds = ['contracts', 'counterparties', 'layers', 'types'] as const;
export type DictionaryKind = typeof dictionaryKinds[number];
export function isDictionaryKind(value: unknown): value is DictionaryKind {
  return typeof value === 'string' && (dictionaryKinds as readonly string[]).includes(value);
}
export function normalizeDictionaryText(value: string): string {
  const text = value.normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/gu, ' ').trim();
  let open = false,inner=false;
  let output = '';
  for (const char of text) {
    if (open&&char==='„'&&!inner){inner=true;output+=char;continue;}
    if (inner&&char==='“'){inner=false;output+=char;continue;}
    if (char === '«' || char === '»' || char === '"' || char === '“' || char === '”' || char === '„') {
      if ((char === '«' || char === '„') && open || char === '»' && !open) throw new Error('Непарные кавычки.');
      output += open ? '»' : '«'; open = !open;
    } else output += char;
  }
  if (open||inner) throw new Error('Непарные кавычки.');
  return output;
}
export type DictionaryRow = {id:number; name?:string; number?:string; title?:string|null; code?:string; isActive:boolean; isSupplier?:boolean; isContractor?:boolean; isManufacturer?:boolean; manufacturerId?:number|null};

/** Apply the OLK presentation rules, without treating similar legal entities as equal. */
export function organizationLabel(value:string):string {
  const s=normalizeDictionaryText(value)
  const m=/^(ООО|ОАО|ЗАО|АО|ПАО|РУПП|ЧТПУП)\s*(.+)$/iu.exec(s)
  if(!m||!m[1]||!m[2]||!/[\s«]/u.test(s.slice(m[1].length, m[1].length+1)))return s
  const body=m[2].trim()
  const legal=m[1].toUpperCase()
  return legal+' '+(body.includes('«')||body.includes('/')?body:'«'+body+'»')
}
