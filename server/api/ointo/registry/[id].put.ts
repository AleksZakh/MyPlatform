import { defineEventHandler } from 'h3';
import { updateRegistry } from '../../../services/ointo/registry';
export default defineEventHandler(updateRegistry);
