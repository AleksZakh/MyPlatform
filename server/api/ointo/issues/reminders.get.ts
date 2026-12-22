import {defineEventHandler} from 'h3'
import {loanNotices} from '../../../services/ointo/returns'
export default defineEventHandler(loanNotices)
