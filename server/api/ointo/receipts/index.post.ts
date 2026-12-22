import {defineEventHandler} from 'h3'
import {postReceipt} from '../../../services/ointo/receipts'
export default defineEventHandler(postReceipt)
