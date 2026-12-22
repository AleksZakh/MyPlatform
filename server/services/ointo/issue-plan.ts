import { Prisma } from '@prisma/client'
import { createError } from 'h3'
import type { LotChoice, LotLine } from '../../../shared/ointo-issues'

export function reject(message:string, statusCode=409):never {
  throw createError({statusCode,message})
}

// Include descendants exactly once. The same order is used by the preview and commit.
export function expandRoots(roots:number[], edges:{parentId:number;childId:number}[]) {
  const parents=new Set<number>(), children=new Map<number,number[]>()
  for(const {parentId,childId} of edges){
    if(parents.has(childId))reject('У компонента несколько комплексов. Проверьте состав.')
    parents.add(childId)
    const list=children.get(parentId)||[]
    list.push(childId)
    children.set(parentId,list)
  }
  const result:{id:number;rootId:number}[]=[], seen=new Set<number>()
  for(const rootId of roots){
    if(parents.has(rootId))reject('Компонент выдаётся только в составе комплекса.')
    const queue=[rootId]
    for(let i=0;i<queue.length;i++){
      const id=queue[i]!
      if(seen.has(id))reject('Проверьте повторяющиеся позиции и состав комплекса.')
      if(result.length>=250)reject('Допускается до 250 экземпляров с учётом состава.')
      seen.add(id)
      result.push({id,rootId})
      queue.push(...(children.get(id)||[]))
    }
  }
  return result
}

export function allocate(lots:LotChoice[], quantity:string, lotId:number|null, precision:number) {
  let left=new Prisma.Decimal(quantity)
  if(!left.isPositive()||left.isZero()||left.decimalPlaces()>precision)
    reject('Проверьте количество. Допустимо знаков после запятой — '+precision+'.',400)
  const result:LotLine[]=[]
  for(const lot of lots){
    if(lotId!==null && lot.id!==lotId)continue
    const take=Prisma.Decimal.min(left,new Prisma.Decimal(lot.balance))
    if(take.lte(0))continue
    result.push({...lot,quantity:take.toFixed()})
    left=left.minus(take)
    if(left.isZero())return result
  }
  return reject(lotId?'В выбранной партии недостаточно материала.':'Недостаточно материала в выбранном месте хранения.')
}
