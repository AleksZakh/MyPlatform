import type { Prisma } from '@prisma/client'
import {addDays} from '../../../shared/ointo-returns'

type Filter=Prisma.OintoIssueWhereInput
export function currentDue(issue:{dueDate:Date|null;loanActions:{newDueDate:Date|null}[]}){
  return issue.loanActions.find(a=>a.newDueDate)?.newDueDate??issue.dueDate
}
// Extensions can only increase the date. Every recorded date must precede the cutoff.
function before(day:string):Filter{
  const cutoff=new Date(day)
  return {dueDate:{lt:cutoff},loanActions:{none:{newDueDate:{gte:cutoff}}}}
}
const onLoan={loan:{isNot:null}}
const back={loan:{is:null}}
const active:Filter={assets:{some:onLoan}}
export function journalFilter(mode:string,today:string):Filter{
  switch(mode){
    case 'active': return active
    case 'today': return {AND:[active,before(addDays(today,1)),{NOT:before(today)}]}
    case 'soon': return {AND:[active,before(addDays(today,8)),{NOT:before(addDays(today,1))}]}
    case 'overdue': return {AND:[active,before(today)]}
    case 'remind': return {AND:[active,before(addDays(today,8))]}
    case 'partial': return {AND:[active,{assets:{some:back}}]}
    case 'closed': return {dueDate:{not:null},assets:{none:onLoan}}
    case 'materials': return {dueDate:null}
    default: return {}
  }
}
