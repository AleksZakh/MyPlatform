import { defineEventHandler } from 'h3';
import { listRegistryRefs } from '../../../../services/ointo/registry';
export default defineEventHandler(listRegistryRefs);
