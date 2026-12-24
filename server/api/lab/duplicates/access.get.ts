import {defineEventHandler} from 'h3'
import {admin} from '~~/server/services/lab/duplicates/access'
export default defineEventHandler(async event=>{
  try{await admin(event);return {allowed:true}}
  catch(e:unknown){if([401,403].includes((e as {statusCode?:number}).statusCode||0))return {allowed:false};throw e}
})
