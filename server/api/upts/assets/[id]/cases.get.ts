import {defineEventHandler,getRouterParam} from 'h3';
import {positiveId} from '../../../../services/work/input';
import {assetCases} from '../../../../services/upts-assets';
export default defineEventHandler(event=>assetCases(event,positiveId(getRouterParam(event,'id'))));
