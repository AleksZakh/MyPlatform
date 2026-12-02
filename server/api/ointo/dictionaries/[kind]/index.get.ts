import { defineEventHandler } from 'h3';
import { listDictionaries } from '../../../../services/ointo/dictionaries';
export default defineEventHandler(listDictionaries);
