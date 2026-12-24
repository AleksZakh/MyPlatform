// Site-specific definitions live in this file. A standard field uses a Definition,
// and a lookup across several tables can supply its own read-only adapter.
import type {Adapter,Definition} from './sources'
import {fail} from '../lab/duplicates/catalog'

export const additionalFields:Definition[]=[]
export const customReaders:Omit<Adapter,'merge'>[]=[
  {
    key:'UptsProject.project.name',label:'Проекты',unit:'УПТС',kind:'general',field:'Название проекта',
    async read(tx,ids){
      const projectIds=ids?.map(s=>/^[1-9]\d{0,9}$/.test(s)&&+s<=2147483647?Number(s):fail('Некорректный ID проекта.',400))
      const projects=await tx.uptsProject.findMany({
        where:projectIds?{projectId:{in:projectIds}}:{},orderBy:{projectId:'asc'},
        select:{projectId:true,projectType:true,project:{select:{name:true,archivedAt:true}}}
      })
      return projects.map(r=>({id:String(r.projectId),name:r.project.name,aliases:[],active:!r.project.archivedAt,
        detail:r.projectType,pins:{'Тип проекта':r.projectType}}))
    }
  }
]
