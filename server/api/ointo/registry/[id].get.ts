import { defineEventHandler } from 'h3';
import { getRegistry } from '../../../services/ointo/registry';
export default defineEventHandler(getRegistry);
