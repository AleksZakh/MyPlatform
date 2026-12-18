import { defineEventHandler } from 'h3'
import { postMetrology } from '../../../../services/ointo/metrology'
export default defineEventHandler(postMetrology)
