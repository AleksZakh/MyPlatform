import {defineEventHandler} from 'h3'
import {issueJournal} from '../../../services/ointo/issues'
export default defineEventHandler(issueJournal)
