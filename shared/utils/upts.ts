import type { WorkTaskDTO } from '../types/work';
import type { UptsSnapshot } from '../types/upts';
export function taskSummary(
  tasks: Pick<
    WorkTaskDTO,
    'status' | 'dueDate' | 'blockedReason' | 'assigneeId'
  >[],
  today: string,
) {
  const done = tasks.filter((t) => t.status === 'DONE').length;
  return {
    total: tasks.length,
    done,
    active: tasks.length - done,
    overdue: tasks.filter(
      (t) => t.status !== 'DONE' && t.dueDate && t.dueDate.slice(0, 10) < today,
    ).length,
    blocked: tasks.filter(
      (t) => t.status !== 'DONE' && !!t.blockedReason.trim(),
    ).length,
    unassigned: tasks.filter((t) => t.status !== 'DONE' && !t.assigneeId)
      .length,
    percent: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
  };
}
export function filterUpts(data: UptsSnapshot, filters: {
  projectId?: number | null; contractId?: number | null; employeeId?: number | null; q?: string; documentType?:string; objectStatus?:string;
}) {
  const q = (filters.q || '').trim().toLocaleLowerCase('ru');
  const matches = (...values: (string | null | undefined)[]) => !q || values.some(v => v?.toLocaleLowerCase('ru').includes(q));
  let projects = data.projects.filter(p => (!filters.projectId || p.id === filters.projectId) && (!filters.contractId || p.upts.contracts.some(c=>c.id===filters.contractId)));
  const byId = new Map(projects.map(p=>[p.id,p]));
  const contractsByProject = new Map(projects.map(p=>[p.id,new Map(p.upts.contracts.map(c=>[c.id,c] as const))] as const));
  const tasks = data.tasks.filter(t => {
    const p=byId.get(t.projectId!); if(!p) return false;
    if(filters.contractId && t.uptsContractId!==filters.contractId) return false;
    if(filters.employeeId && t.assigneeId!==filters.employeeId) return false;
    const c=t.uptsContractId?contractsByProject.get(p.id)?.get(t.uptsContractId):undefined;
    if(filters.documentType && !c?.documentTypes?.includes(filters.documentType))return false;
    if(filters.objectStatus && c?.objectStatus!==filters.objectStatus)return false;
    return matches(t.title,t.description,p.name,t.assignee?.fullName,t.assignee?.login,c?.number,c?.name,c?.objectDetails?.road,c?.objectDetails?.stage,c?.objectDetails?.sourceCadastralNumber,c?.objectDetails?.basisContractNumber,c?.objectDetails?.address,c?.objectDetails?.requestNumber,c?.objectDetails?.landCategory);
  });
  const taskContractIds=new Set(tasks.map(t=>t.uptsContractId));
  const taskProjectIds=new Set(tasks.map(t=>t.projectId));
  projects=projects.map(p=>({...p,upts:{...p.upts,contracts:p.upts.contracts.filter(c=>
    (!filters.contractId||c.id===filters.contractId) &&
    (!filters.objectStatus||c.objectStatus===filters.objectStatus) &&
    (!filters.documentType||!!c.documentTypes?.includes(filters.documentType)) &&
    (!filters.employeeId||taskContractIds.has(c.id)) &&
    (matches(c.number,c.name,p.name,c.objectDetails?.road,c.objectDetails?.stage,c.objectDetails?.sourceCadastralNumber,c.objectDetails?.basisContractNumber,c.objectDetails?.address,c.objectDetails?.requestNumber,c.objectDetails?.landCategory)||taskContractIds.has(c.id))
  )}}));
  if(filters.employeeId||q)projects=projects.filter(p=>taskProjectIds.has(p.id)||p.upts.contracts.length>0||(!filters.employeeId&&matches(p.name)));
  if(filters.documentType||filters.objectStatus)projects=projects.filter(p=>p.upts.contracts.length>0);
  return {...data,projects,tasks};
}
