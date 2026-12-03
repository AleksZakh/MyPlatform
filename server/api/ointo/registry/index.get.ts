import { defineEventHandler } from 'h3';
import { listRegistry } from '../../../services/ointo/registry';
export default defineEventHandler(listRegistry);
