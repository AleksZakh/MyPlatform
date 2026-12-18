import { defineEventHandler } from 'h3'
import { getMetrology } from '../../../../services/ointo/metrology'
export default defineEventHandler(getMetrology)
