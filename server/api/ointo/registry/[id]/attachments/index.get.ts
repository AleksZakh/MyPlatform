import { defineEventHandler } from 'h3';
import { listAttachments } from '../../../../../services/ointo/attachments';
export default defineEventHandler(listAttachments);
