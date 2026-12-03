import { defineEventHandler } from 'h3';
import { createRegistry } from '../../../services/ointo/registry';
export default defineEventHandler(createRegistry);
