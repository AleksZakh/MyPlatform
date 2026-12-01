import {defineEventHandler,getRouterParam} from 'h3';
import {positiveId} from '../../../../services/work/input';
import {objectHistory} from '../../../../services/upts-history';
export default defineEventHandler(event=>objectHistory(event,positiveId(getRouterParam(event,'contractId'))));
