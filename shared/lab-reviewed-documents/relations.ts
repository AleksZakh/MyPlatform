export const relationKinds = ['typeMaterial','supplierManufacturer','materialManufacturer','objectCounterparty'] as const;
export type RelationKind = typeof relationKinds[number];
export const relationLabels: Record<RelationKind,{title:string;left:string;right:string}> = {
  typeMaterial:{title:'Код документа — материал',left:'Код документа',right:'Материал'},
  supplierManufacturer:{title:'Поставщик смеси — производитель',left:'Поставщик смеси',right:'Производитель'},
  materialManufacturer:{title:'Материал — производитель',left:'Материал',right:'Производитель'},
  objectCounterparty:{title:'Объект — контрагент',left:'Объект',right:'Контрагент'},
};
export function isRelationKind(value:unknown):value is RelationKind {
  return typeof value==='string' && (relationKinds as readonly string[]).includes(value);
}
export type RelationOption = {id:number;name:string;active:boolean};
export type RelationRow = RelationOption;
