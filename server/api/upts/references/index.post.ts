import {defineEventHandler} from 'h3';
import {saveReference} from '../../../services/upts-references';
import {workBody} from '../../../services/work/access';
export default defineEventHandler(async event=>saveReference(event,await workBody(event)));
