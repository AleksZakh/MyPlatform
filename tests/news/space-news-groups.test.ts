import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNewsInput,NEWS_AUDIENCES} from '../../shared/utils/space-news';
import {buildNewsVisibility} from '../../server/services/space-news-audience';
import {releaseNewsInput,RELEASE_NEWS} from '../../shared/utils/space-release-news';

const valid={title:'Новость',summary:'Кратко',body:'Текст',category:'COMPANY',audience:'SPACE_GROUP',departmentId:null,groupIds:[4,9],status:'PUBLISHED',publishAt:null,isPinned:false};
const now=new Date('2026-12-03T09:00:00Z');
const direct={id:12,authType:'DOMAIN',department:{id:7,isActive:true}};
const external={id:21,authType:'EXTERNAL',department:{id:7,isActive:true}};
const domainId='12345678-1234-1234-1234-123456789abc';
function match(row:any,filter:any):boolean {
  // Small evaluator for the exact Prisma query operators used by the visibility helper.
  return Object.entries(filter).every(([key,value]:[string,any])=>{
    if(key==='OR')return value.some((part:any)=>match(row,part));
    const actual=row[key];
    if(value!==null&&typeof value==='object'){
      if('some' in value)return Array.isArray(actual)&&actual.some(item=>match(item,value.some));
      if('in' in value)return value.in.includes(actual);
      if('lte' in value)return actual!==null&&actual!==undefined&&actual<=value.lte;
      return !!actual&&match(actual,value);
    }
    return actual===value;
  });
}
function group({active=true,users=[] as number[],domains=[] as {id:string;active:boolean}[]}={}){
  return {group:{isActive:active,users:users.map(userId=>({userId})),domainGroups:domains.map(d=>({domainGroup:{isActive:d.active,directoryObjectId:d.id}}))}};
}
const post=(targets:any[],extra:Record<string,unknown>={})=>({audience:'SPACE_GROUP',status:'PUBLISHED',publishAt:new Date('2026-12-03T08:00:00Z'),groupTargets:targets,...extra});
const visible=(p:any,actor=direct,ids:string[]=[])=>match(p,buildNewsVisibility(actor,now,ids));

test('new audience supports multiple groups and normalizes duplicates',()=>{
  assert.equal(NEWS_AUDIENCES.SPACE_GROUP,'Группы Space');
  assert.deepEqual(parseNewsInput({...valid,groupIds:[9,4,9]})?.groupIds,[4,9]);
});
test('require at least one group for a draft or publication',()=>{
  for(const status of ['DRAFT','PUBLISHED'])assert.equal(parseNewsInput({...valid,status,groupIds:[]}),null);
});
test('reject invalid group IDs and oversized payloads',()=>{
  for(const groupIds of [null,{},'4',[0],[-1],['4'],[1.5],[2147483648],Array.from({length:1001},(_,i)=>i+1)])assert.equal(parseNewsInput({...valid,groupIds}),null);
});
test('cannot combine department and Space groups, nor leave stale group IDs on other audiences',()=>{
  assert.equal(parseNewsInput({...valid,departmentId:7}),null);
  for(const audience of ['ALL','EMPLOYEES','DEPARTMENT'])assert.equal(parseNewsInput({...valid,audience,departmentId:audience==='DEPARTMENT'?7:null}),null);
});
test('legacy requests are compatible; archive may be empty after a group is deleted',()=>{
  const {groupIds,...old}=valid;
  assert.deepEqual(parseNewsInput({...old,audience:'EMPLOYEES'})?.groupIds,[]);
  assert.equal(parseNewsInput(old),null);
  assert.ok(parseNewsInput({...valid,status:'ARCHIVED',groupIds:[]}));
});
test('release news keeps its original employee audience',()=>{
  for(const p of RELEASE_NEWS){const input=parseNewsInput(releaseNewsInput(p));assert.equal(input?.audience,'EMPLOYEES');assert.deepEqual(input?.groupIds,[]);}
});
test('membership in any selected active group permits reading',()=>{
  assert.ok(visible(post([group({users:[5]}),group({users:[12]})])));
  assert.equal(visible(post([group({users:[5]}),group({users:[13]})])),false);
});
test('removing membership, disabling or deleting the target group revokes access',()=>{
  assert.equal(visible(post([group({active:false,users:[12]})])),false);
  assert.equal(visible(post([group()])),false);
  assert.equal(visible(post([])),false);
});
test('linked active AD group can grant; inactive or unresolved directory groups cannot',()=>{
  const g=group({domains:[{id:domainId,active:true}]});
  assert.ok(visible(post([g]),direct,[domainId]));
  assert.equal(visible(post([g])),false);
  assert.equal(visible(post([group({domains:[{id:domainId,active:false}]})]),direct,[domainId]),false);
  assert.equal(visible(post([group({active:false,domains:[{id:domainId,active:true}]})]),direct,[domainId]),false);
});
test('explicit external Space group members are allowed; external AD IDs cannot grant',()=>{
  assert.ok(visible(post([group({users:[21]})]),external));
  assert.equal(visible(post([group({domains:[{id:domainId,active:true}]})]),external,[domainId]),false);
  assert.equal(visible(post([group({users:[12]})]),external),false);
});
test('group targeting never bypasses publication status or schedule',()=>{
  const g=group({users:[12]});
  for(const status of ['DRAFT','ARCHIVED'])assert.equal(visible(post([g],{status})),false);
  assert.equal(visible(post([g],{publishAt:new Date('2026-12-03T10:00:00Z')})),false);
  assert.equal(visible(post([g],{publishAt:null})),false);
});
test('existing audience restrictions remain intact',()=>{
  assert.ok(visible(post([],{audience:'ALL'}),external));
  assert.ok(visible(post([],{audience:'EMPLOYEES'})));
  assert.equal(visible(post([],{audience:'EMPLOYEES'}),external),false);
  assert.ok(visible(post([],{audience:'DEPARTMENT',departmentId:7})));
  assert.equal(visible(post([],{audience:'DEPARTMENT',departmentId:8})),false);
  assert.equal(visible(post([],{audience:'DEPARTMENT',departmentId:7}),external),false);
});
