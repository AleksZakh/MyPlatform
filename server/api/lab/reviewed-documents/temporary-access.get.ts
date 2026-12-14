import {defineEventHandler,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermanentAdmin,grantList} from '~~/server/services/lab/reviewed-documents/temporary-access';
export default defineEventHandler(async event=>{setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});const actor=await requirePermanentAdmin(event);return grantList(event,prisma,actor);});
