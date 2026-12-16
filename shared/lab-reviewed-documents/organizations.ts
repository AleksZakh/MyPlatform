export const roles = ['all','manufacturer','supplier','contractor'] as const
export type RoleFilter = typeof roles[number]
export type Source = {id:number; name:string; note:string|null; receipts:number}
export type Organization = {
  id:number|null
  name:string
  isActive:boolean
  isSupplier:boolean
  isContractor:boolean
  isManufacturer:boolean
  manufacturerId:number|null
  sources:Source[]
  updatedAt:string|null
}
