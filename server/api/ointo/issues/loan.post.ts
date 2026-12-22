import {defineEventHandler} from 'h3'
import {postLoan} from '../../../services/ointo/returns'
export default defineEventHandler(postLoan)
