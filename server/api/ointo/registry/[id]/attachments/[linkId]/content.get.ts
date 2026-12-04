import { defineEventHandler } from 'h3';
import { readAttachment } from '../../../../../../services/ointo/attachments';
export default defineEventHandler(readAttachment);
