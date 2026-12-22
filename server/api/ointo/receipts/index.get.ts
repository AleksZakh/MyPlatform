import {defineEventHandler} from 'h3'
import {journal} from '../../../services/ointo/receipts'
export default defineEventHandler(journal)
