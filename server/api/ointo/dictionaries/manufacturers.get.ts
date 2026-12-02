import { defineEventHandler } from 'h3';
import { listManufacturers } from '../../../services/ointo/dictionaries';
export default defineEventHandler(listManufacturers);
