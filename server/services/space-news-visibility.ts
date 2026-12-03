import type { H3Event } from 'h3';
import { prisma } from '../utils/prisma';
import { resolveDomainGroupIds } from './domain-group-directory.service';
import { buildNewsVisibility } from './space-news-audience';

type NewsViewer={id:number;authType:string;status:string;login:string|null;directoryObjectId:string|null;department?:{id:number;isActive:boolean}|null};
/** Unlike permission resolution, news audience resolution must also consider groups with no access grants. */
export async function newsVisibility(event:H3Event,user:NewsViewer,now:Date) {
  let ids:string[]=[];
  if(user.authType==='DOMAIN'&&user.status==='ACTIVE'&&user.login&&user.directoryObjectId){
    // Avoid an LDAP query when no currently visible group publication uses linked AD groups.
    const linked=await prisma.spaceGroupDomain.findFirst({where:{domainGroup:{isActive:true},group:{isActive:true,newsTargets:{some:{post:{audience:'SPACE_GROUP',status:'PUBLISHED',publishAt:{lte:now}}}}}},select:{groupId:true}});
    if(linked){
      try { ids=await resolveDomainGroupIds(event,user.directoryObjectId,user.login); }
      catch { /* Fail closed for AD membership; direct Space membership still works. */ }
    }
  }
  return buildNewsVisibility(user,now,ids);
}
