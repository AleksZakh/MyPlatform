import { defineEventHandler } from 'h3';
import { saveDictionary } from '../../../../services/ointo/dictionaries';
export default defineEventHandler(event=>saveDictionary(event,false));
