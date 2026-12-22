import {defineEventHandler} from 'h3'
import {postIssue} from '../../../services/ointo/issues'
export default defineEventHandler(postIssue)
