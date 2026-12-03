import type { Prisma } from '@prisma/client';
import { visibleNewsWhere } from '../../shared/utils/space-news';
import { spaceGroupMembership } from './space-group-access.service';

/** Every read uses current group relations. No group IDs supplied by the browser. */
export function buildNewsVisibility(actor:{id:number;authType:string;department?:{id:number;isActive:boolean}|null},now:Date,directoryIds:string[]=[]):Prisma.SpaceNewsPostWhereInput {
  const base=visibleNewsWhere(actor,now);
  const group:Prisma.SpaceNewsPostWhereInput={audience:'SPACE_GROUP',groupTargets:{some:{group:spaceGroupMembership(actor.id,actor.authType==='DOMAIN'?directoryIds:[])}}};
  return {...base,OR:[...base.OR,group]};
}
