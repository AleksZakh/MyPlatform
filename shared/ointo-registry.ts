export const OINTO_REGISTRY_RESOURCE = 'ointo.registry';
export const REGISTRY_PAGE_SIZE = 50;
export const REGISTRY_SORTS = ['name','code','inventory','date','id'] as const;
export type RegistrySort = typeof REGISTRY_SORTS[number];
export type RegistryRefKind = 'materials'|'catalog'|'accounting'|'parents'|'users'|'departments'|'orgDepartments'|'territories'|'locations'|'statuses';
export type RegistryRef = { id:number; name:string; code?:string|null };
export type RegistryPage<T> = {data:T[];total:number;page:number;pageSize:number};
export type AssignmentInput = {molId:number|null;holderId:number|null;departmentId:number|null;orgDepartmentId:number|null;territoryId:number|null;locationId:number|null;statusId:number|null};
export type AccountingInput = {inventoryNumber:string;initialCost:string|null;accountingDate:string|null;category:'OS'|'TMC'|null;leased:boolean|null};
export type AccountingChoice = {mode:'none'}|{mode:'existing';id:number}|{mode:'new';data:AccountingInput};
export type RegistryCreate = {equipmentCode:string;catalogItemId:number;serialNumber:string|null;note:string|null;accounting:AccountingChoice;parentId:number|null;assignment:AssignmentInput|null};
export type RegistryUpdate = {version:number;catalogItemId:number;serialNumber:string|null;note:string|null};
export type RegistryRow = AssignmentInput & {maintenance?:import('./ointo-metrology').Due|null;id:number;equipmentCode:string;legacyId:string|null;catalogItemId:number;name:string;catalogCode:string;typeName:string;serialNumber:string|null;note:string|null;version:number;accountingAssetId:number|null;inventoryNumber:string|null;initialCost:string|null;accountingDate:string|null;category:'OS'|'TMC'|null;leased:boolean|null;parentId:number|null;parentName:string|null;parentCode:string|null;childrenCount:number;molName:string|null;holderName:string|null;departmentName:string|null;orgDepartmentName:string|null;territoryName:string|null;locationName:string|null;statusName:string|null;createdAt:string};
export function emptyAssignment():AssignmentInput {return {molId:null,holderId:null,departmentId:null,orgDepartmentId:null,territoryId:null,locationId:null,statusId:null};}
export function displayRegistryDate(value:string|null|undefined):string {if(!value)return '—';const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(value);return m?`${m[3]}.${m[2]}.${m[1]}`:'—';}
