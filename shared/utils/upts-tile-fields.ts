import type {UptsContractDTO} from '../types/upts';
import {UPTS_CONTRACT_TYPES} from '../types/upts-library';
import {formatWorkDate} from './work-board';
export const TILE_FIELDS={road:'Объект',stage:'Этап',contract:'Договор',number:'Условный номер',name:'Название',type:'Тип объекта',cadastral:'Кадастровый номер',address:'Местоположение',area:'Площадь / протяжённость',rights:'Вид права',holders:'Правообладатель',category:'Категория земель',request:'Номер заявки',start:'Начало работ',end:'Окончание работ'} as const;
export type TileField=keyof typeof TILE_FIELDS;
export const DEFAULT_TILE_FIELDS:TileField[]=['road','stage','contract'];
export function normalizeTileFields(value:unknown):TileField[]{
 return Array.isArray(value)?[...new Set(value.filter((key):key is TileField=>typeof key==='string'&&Object.hasOwn(TILE_FIELDS,key)))]:[...DEFAULT_TILE_FIELDS];
}
export function tileValue(object:UptsContractDTO,key:TileField):string{
 const d=object.objectDetails;
 const values:Record<TileField,string|undefined|null>={
 road:d?.road,stage:d?.stage,contract:[d?.basisContractNumber,d?.basisContractDate?'от '+formatWorkDate(d.basisContractDate):''].filter(Boolean).join(' '),
 number:object.number,name:object.name,type:object.contractType?UPTS_CONTRACT_TYPES[object.contractType]:undefined,cadastral:d?.sourceCadastralNumber,address:d?.address,
 area:d?.oksKind==='LINEAR'?(d.sourceLength?d.sourceLength+' км':''):(d?.sourceArea?d.sourceArea+' кв. м':''),rights:d?.rightKind,holders:d?.rightHolders?.join(', '),category:d?.landCategory,request:d?.requestNumber,start:formatWorkDate(d?.workStartDate),end:formatWorkDate(object.dueDate)
 };return values[key]||'Не указано';
}
