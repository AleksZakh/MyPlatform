import {scan} from '../../../../shared/data-admin/scan'
import type {Job,Update} from '../../../../shared/data-admin/types'
const send=(m:Update)=>self.postMessage(m)
self.onmessage=(event:MessageEvent<Job>)=>{
  let last=-1
  try{
    const result=scan(event.data,(progress,status)=>{
      if(progress!==last){send({progress,status});last=progress}
    })
    send({result})
  }catch(e){send({error:e instanceof Error?e.message:'Ошибка поиска совпадений.'})}
}
