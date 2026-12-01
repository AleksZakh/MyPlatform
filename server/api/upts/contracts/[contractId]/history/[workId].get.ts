import {defineEventHandler,getRouterParam} from 'h3';
import {z} from 'zod';
import {positiveId,parse} from '../../../../../services/work/input';
import {objectHistory} from '../../../../../services/upts-history';
export default defineEventHandler(event=>objectHistory(event,positiveId(getRouterParam(event,'contractId')),parse(z.string().uuid(),getRouterParam(event,'workId'))));
