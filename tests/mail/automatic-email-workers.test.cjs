const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
function load(file, modules) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  const result = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
  assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0, file);
  const m = {exports:{}};
  new Function('require', 'module', 'exports', 'useRuntimeConfig', result.outputText)((id) => {
    if (!Object.hasOwn(modules,id)) throw Error('Unmocked module '+id);
    return modules[id];
  },m,m.exports,()=>({smtp:{host:'smtp.invalid',from:'space@example.invalid'},siteUrl:'https://space.example.invalid'}));
  return m.exports;
}
const decision = load('shared/utils/automatic-email-preference.ts',{});
function guard(value, reject = false) {
  const ids=[];
  const api=load('server/utils/automatic-email.ts', {
    './prisma':{prisma:{userPreference:{findUnique:async(q)=>{
      ids.push(q.where.userId);if(reject)throw Error('DB unavailable');
      return value===undefined?null:{data:{notifications:{emailNotifications:value}}};
    }}}},
    '../../shared/utils/automatic-email-preference': decision,
  });
  return {...api,ids};
}
test('preference service reads the recipient ID; never falls through on DB failure',async()=>{
  const g=guard(false);
  assert.equal(await g.maySendAutomaticEmail(19),false);
  assert.deepEqual(g.ids,[19]);
  await assert.rejects(g.maySendAutomaticEmail(0));
  await assert.rejects(guard(true,true).maySendAutomaticEmail(19));
  assert.equal(await guard(undefined).maySendAutomaticEmail(19),true);
});
async function upts(enabled, dbFailure=false, failChatOnce=false) {
  const g=guard(enabled,dbFailure); let sent=0, chats=0, chatAttempts=0;
  const job={id:'job',actorId:10,recipientId:19,taskId:42,body:'Example',attempts:0,chatSentAt:null,emailSentAt:null,emailSkippedAt:null};
  const uptsNotification={
    findMany:async({where})=>{
      assert.deepEqual(where.AND[1].OR,[{chatSentAt:null},{emailSentAt:null,emailSkippedAt:null}]);
      return !job.chatSentAt||(!job.emailSentAt&&!job.emailSkippedAt)?[{...job}]:[];
    },
    updateMany:async({where})=>{
      assert.deepEqual(where.AND[1].OR,[{chatSentAt:null},{emailSentAt:null,emailSkippedAt:null}]);return {count:1};
    },
    findUniqueOrThrow:async()=>({...job}),
    update:async({data})=>{Object.assign(job,data);return {...job};},
  };
  const tx={uptsNotification,chatConversation:{upsert:async()=>({id:1}),update:async()=>{}},chatMember:{createMany:async()=>{}},chatMessage:{upsert:async()=>{chats++;}}};
  const prisma={uptsNotification,user:{findUnique:async()=>({email:'user@example.invalid',status:'ACTIVE',deletedAt:null})},workTask:{findUnique:async()=>({id:42,assigneeId:19})},$transaction:async(cb)=>{if(++chatAttempts===1&&failChatOnce)throw Error('Chat unavailable');return cb(tx);}};
  const w=load('server/services/upts-notifications.ts',{
    '../utils/prisma':{prisma}, '../utils/automatic-email':g,
    '../utils/smtp-transport':{createSpaceSmtpTransport:()=>({sendMail:async()=>{sent++;return {accepted:['user@example.invalid']};},close(){}})},
    './chat/notify':{notifyDialog:async()=>{}}, './chat/validation':{pairKey:()=> 'pair'},
  });
  await w.deliverUptsNotifications(); await w.deliverUptsNotifications();
  return {job,sent,chats,ids:g.ids};
}
test('UPTS opt-out: chat delivered, email recorded as skipped, no repeat',async()=>{
  const r=await upts(false);assert.equal(r.chats,1);assert.equal(r.sent,0);assert.ok(r.job.chatSentAt);assert.ok(r.job.emailSkippedAt);assert.equal(r.job.emailSentAt,null);assert.deepEqual(r.ids,[19]);assert.equal(r.job.lastError,null);
});
test('UPTS allowed: both channels work, skipped timestamp remains empty',async()=>{
  const r=await upts(true);assert.equal(r.chats,1);assert.equal(r.sent,1);assert.ok(r.job.emailSentAt);assert.equal(r.job.emailSkippedAt,null);
});
test('UPTS chat retry does not resend suppressed email',async()=>{
  const r=await upts(false,false,true);assert.equal(r.chats,1);assert.equal(r.sent,0);assert.ok(r.job.chatSentAt);assert.ok(r.job.emailSkippedAt);assert.deepEqual(r.ids,[19]);
});
test('UPTS DB lookup failure leaves mail retryable without SMTP attempt',async()=>{
  const r=await upts(true,true);assert.equal(r.chats,1);assert.equal(r.sent,0);assert.equal(r.job.emailSentAt,null);assert.equal(r.job.emailSkippedAt,null);assert.ok(r.job.lastError);
});
async function trips(enabled,dbFailure=false){
 const g=guard(enabled,dbFailure);let sent=0;
 const job={id:2,userId:19,tripId:1,contentKey:'abc',email:'user@example.invalid',status:'PENDING'};
 const prisma={diagnosticTripEmail:{findMany:async()=>job.status==='PENDING'?[{...job}]:[],updateMany:async({where,data})=>{if(where.id===job.id&&where.status===job.status){Object.assign(job,data);return {count:1};}return {count:0};}},diagnosticTrip:{findUnique:async()=>({status:'PLANNED',contentKey:'abc',finish:new Date('2099-01-01')})},user:{findUnique:async()=>({deletedAt:null})}};
 const w=load('server/services/diagnostic/trip-email-worker.ts',{'../../utils/prisma':{prisma},'../../utils/automatic-email':g,'../../utils/diagnostic-trip-mail':{sendDiagnosticTripMail:async()=>{sent++;return 'msg-2';}},'../../../shared/utils/diagnostic-trip-lifecycle':{tripToday:()=> '2026-12-03'}});
 await w.processTripEmails();await w.processTripEmails();return {job,sent,ids:g.ids};
}
test('ODIS trip disabled: terminal SKIPPED, no SMTP, no false sent timestamp',async()=>{
 const r=await trips(false);assert.equal(r.sent,0);assert.equal(r.job.status,'SKIPPED');assert.equal(r.job.sentAt,undefined);assert.deepEqual(r.ids,[19]);
});
test('ODIS trip enabled: ordinary success',async()=>{
 const r=await trips(true);assert.equal(r.sent,1);assert.equal(r.job.status,'SENT');assert.ok(r.job.sentAt);
});
test('ODIS DB failure does not send email',async()=>{
 const r=await trips(true,true);assert.equal(r.sent,0);assert.equal(r.job.status,'FAILED');assert.equal(r.job.sentAt,undefined);
});
async function invitation(enabled){
 const g=guard(enabled);let sent=0;let state={};
 const current={id:'inv',projectId:1,userId:19,inviterId:10,status:'PENDING',expiresAt:new Date('2099-01-01'),user:{status:'ACTIVE',authType:'EXTERNAL',email:'user@example.invalid'},inviter:{status:'ACTIVE',fullName:'Sender'},project:{name:'Test',scope:'TEAM',archivedAt:null}};
 const table={findUniqueOrThrow:async()=>current,findUnique:async()=>current,updateMany:async({data})=>{Object.assign(state,data);return {count:1};}};
 const prisma={workProjectInvitation:table,$transaction:async(cb)=>cb({workProjectInvitation:table,auditLog:{create:async()=>{}}})};
 const w=load('server/services/work/invitation-mail.ts',{'../../utils/prisma':{prisma},'../../utils/automatic-email':g,'../ad-directory.service':{findDomainUser:async()=>{throw Error('Unexpected AD');}},'../../utils/chat-invitation-mail':{sendProjectNotificationEmail:async()=>{sent++;return {messageId:'msg'};}},'../usage':{recordUsage:()=>{}},'./policy':{managesProject:()=>true}});
 return {result:await w.notifyActiveProjectInvite({},'inv'),state,sent,ids:g.ids};
}
test('Active project invitation remains accessible with email disabled',async()=>{
 const r=await invitation(false);assert.equal(r.result.ok,true);assert.equal(r.result.emailStatus,'SKIPPED');assert.equal(r.state.emailStatus,'SKIPPED');assert.equal(r.sent,0);assert.deepEqual(r.ids,[19]);
});
test('Active project invitation sends mail when allowed',async()=>{
 const r=await invitation(true);assert.equal(r.result.emailStatus,'SENT');assert.equal(r.sent,1);
});
