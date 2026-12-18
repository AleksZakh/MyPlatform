import {defineEventHandler} from 'h3'
import {inbox} from '../../../services/ointo/reminders'
export default defineEventHandler(inbox)
