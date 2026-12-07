// Tests use the project's existing TypeScript dev dependency. No SMTP or DB calls.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const root = path.resolve(__dirname,'../..');
function loadTs(rel, mocks = {}, globals = {}) {
  const filename=path.join(root,rel);
  const source=fs.readFileSync(filename,'utf8');
  const compiled=ts.transpileModule(source,{fileName:filename,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
  assert.equal((compiled.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,rel);
  const localRequire=Module.createRequire(filename);
  const exports={}; const mod={exports};
  const req=(id)=>Object.hasOwn(mocks,id)?mocks[id]:id.startsWith('.')&&fs.existsSync(path.resolve(path.dirname(filename),id+'.ts'))?loadTs(path.relative(root,path.resolve(path.dirname(filename),id+'.ts')),mocks,globals):localRequire(id);
  new Function('require','module','exports',...Object.keys(globals),compiled.outputText)(req,mod,exports,...Object.values(globals));
  return mod.exports;
}
const {withSpaceMail,renderSpaceMail}=loadTs('server/utils/space-mail.ts');
const siteUrl='https://space.example.invalid';
const when=new Date('2026-12-06T22:00:00Z');
const base={category:'ОДИС · Работы',siteUrl,generatedAt:when};
test('approved structure: HTML tables, inline CSS, Outlook conditional table, no external resources',()=>{
  const html=renderSpaceMail('Работа','Здравствуйте!\n\nОписание',base);
  assert.match(html,/<!DOCTYPE html>/i);assert.match(html,/АВТОДОР-<br>ИНЖИНИРИНГ/);assert.match(html,/<!--[[]if mso]/);assert.match(html,/max-width:600px/);assert.match(html,/bgcolor="#F04B23"/);assert.doesNotMatch(html,/<(?:script|img|link|iframe|style|svg|form)\b/i);assert.doesNotMatch(html,/\{\{[A-Z_]+\}\}/);assert.match(html,/07\.12\.2026/);
});
test('escape text, category, title and values; keep literal template markers',()=>{
 const html=renderSpaceMail('<img onerror="x">','<script>alert(1)</script> & {{YEAR}}',{...base,category:'"&<>',details:[{label:'<b>',value:'<svg onload=x>'}]});
 assert.doesNotMatch(html,/<(?:img|script|svg|b)\b/i);assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);assert.match(html,/&lt;svg onload=x&gt;/);assert.match(html,/\{\{YEAR\}\}/);assert.match(html,/&quot;&amp;&lt;&gt;/);
});
test('attachment, BCC and message ID preserved, no preferences for manual mail',()=>{
 const input={from:'a@example.invalid',bcc:['b@example.invalid','c@example.invalid'],subject:'Отчёт',text:'Во вложении',messageId:'<x@space.local>',attachments:[{filename:'report.xlsx',path:'/private/report.xlsx'}]};
 const output=withSpaceMail(input,base);assert.deepEqual({...output,html:undefined},{...input,html:undefined});assert.strictEqual(output.attachments,input.attachments);assert.doesNotMatch(output.html,/private\/report|b@example|c@example|Настроить почтовые уведомления/);
});
test('automatic notice adds preferences link in HTML and plain text',()=>{
 const original='Назначена работа\nДоговор: 42';const out=withSpaceMail({subject:'Работа',text:original},{...base,automatic:true,action:{url:'/departments/diagnostic',label:'Открыть ОДИС'}});assert.ok(out.text.startsWith(original));assert.match(out.text,/https:\/\/space.example.invalid\/profile/);assert.match(out.html,/href="https:\/\/space.example.invalid\/profile"/);assert.match(out.html,/Открыть ОДИС/);
});
test('security URL with token fragment is intact and no opt-out',()=>{
 const url=siteUrl+'/reset-password#token=ABC%2F123';const input={subject:'Пароль',text:'Ссылка:\n'+url};const out=withSpaceMail(input,{...base,action:{url,label:'Установить пароль'}});assert.equal(out.text,input.text);assert.match(out.html,/href="https:\/\/space.example.invalid\/reset-password#token=ABC%2F123"/);assert.doesNotMatch(out.html,/Настроить почтовые уведомления|href="[^"]*\/profile"/);
});
test('verification query escaped without changing parameters',()=>{
 const url=siteUrl+'/verify-email?token=A%2BB&mode=1';const out=withSpaceMail({subject:'Проверка',text:url},{...base,action:{url,label:'Подтвердить email'}});assert.equal(out.text,url);assert.match(out.html,/token=A%2BB&amp;mode=1/);assert.doesNotMatch(out.html,/token=A%2BB&mode=1/);
});
for(const url of ['javascript:alert(1)','//evil.example.invalid/a','https://evil.example.invalid/','https://space.example.invalid@evil.example.invalid/','https://x@space.example.invalid/','http://space.example.invalid/'])test('reject untrusted action '+url,()=>{const out=withSpaceMail({subject:'x',text:'Сообщение'},{...base,action:{url,label:'Open malicious'}});assert.doesNotMatch(out.html,/Open malicious/);assert.equal(out.text,'Сообщение');});
test('missing or HTTP base never introduces a guessed link',()=>{for(const value of ['',undefined,'http://space.example.invalid','not a URL']){const out=withSpaceMail({subject:'x',text:'Текст'},{...base,siteUrl:value,automatic:true,action:{url:'/profile',label:'Open'}});assert.equal(out.text,'Текст');assert.doesNotMatch(out.html,/href=/);}});
test('warning uses a separate button color and accessible text, no tracking',()=>{const html=renderSpaceMail('Подходит срок работы','Проверьте срок',{...base,tone:'warning',action:{url:'/',label:'Открыть'}});assert.match(html,/bgcolor="#805B19"/);assert.match(html,/Проверьте срок/);});
const sent=[];let closed=0;
const transport=()=>({sendMail:async options=>{sent.push(options);return {accepted:['test@example.invalid'],messageId:'<accepted@example.invalid>'};},close(){closed++;}});
const cfg={smtp:{host:'smtp.example.invalid',from:'space@example.invalid'},siteUrl};
function service(rel, extraMocks={}, extraGlobals={}) {
 const dir=path.dirname(rel);const smtpRel=path.relative(dir,'server/utils/smtp-transport');const mailRel=path.relative(dir,'server/utils/space-mail');const relative=s=>s.startsWith('.')?s:'./'+s;
 return loadTs(rel,{[relative(smtpRel)]:{createSpaceSmtpTransport:transport},[relative(mailRel)]:{withSpaceMail},...extraMocks},{useRuntimeConfig:()=>cfg,...extraGlobals});
}
function last(){const x=sent.at(-1);assert.equal(typeof x.text,'string');assert.match(x.html,/<!DOCTYPE html>/);return x;}
test('actual profile test service',async()=>{const m=service('server/utils/profile-test-mail.ts');const n=closed;await m.sendProfileTestMail('test@example.invalid');const x=last();assert.equal(x.to,'test@example.invalid');assert.match(x.text,/тестовое письмо/);assert.match(x.html,/Личный кабинет/);assert.doesNotMatch(x.html,/Настроить почтовые уведомления/);assert.equal(closed,n+1);});
test('actual ODIS work and trip service preserves Message-ID and preferences',async()=>{const m=service('server/utils/diagnostic-trip-mail.ts');for(const source of ['work',undefined]){await m.sendDiagnosticTripMail({id:42,email:'test@example.invalid',subject:'Подходит срок работы',body:'Проверка',source});const x=last();assert.equal(x.messageId,`<space-odis-${source??'trip'}-42@space.local>`);assert.match(x.html,/Настроить почтовые уведомления/);}});
test('actual reset, activation, verification retain token links and do not offer opt-out',async()=>{const p=service('server/utils/password-reset-mail.ts');await p.sendPasswordResetEmail('test@example.invalid','test-123');assert.match(last().html,/reset-password#token=test-123/);assert.doesNotMatch(last().html,/Настроить почтовые уведомления/);const m=service('server/utils/mailer.ts');for(const [fn,route] of [['sendActivationEmail','activate-account'],['sendVerificationEmail','verify-email']]){await m[fn]({email:'test@example.invalid',fullName:'<b>Иван</b>',token:'A+B'});const x=last();assert.ok(x.html.includes('/'+route+'?token=A%2BB'));assert.match(x.html,/&lt;b&gt;Иван&lt;\/b&gt;/);assert.doesNotMatch(x.html,/Настроить почтовые уведомления/);}});
test('actual invitation services: active project notification opt-out link, activation without it',async()=>{const m=service('server/utils/chat-invitation-mail.ts');await m.sendProjectNotificationEmail('test@example.invalid','Иван',{id:5,name:'Проект'});assert.match(last().html,/Настроить почтовые уведомления/);await m.sendChatInvitationEmail('test@example.invalid','Иван',{id:5,name:'Проект'});assert.doesNotMatch(last().html,/Настроить почтовые уведомления/);assert.match(last().html,/login\?redirect=/);});
test('actual report handler keeps BCC and attachment, not exposing other recipients',async()=>{const m=service('server/api/diagnostic/reports/[id]/mail.post.ts',{'../../../../services/diagnostic/reports/access':{reportAction:async()=>{}},'../../../../services/diagnostic/reports/archive':{reportAttachment:async()=>({title:'Отчёт',filename:'r.xlsx',path:'/private/r.xlsx'})},'../../../../services/diagnostic/reports/recipients':{reportRecipients:async()=>[{id:1,email:'test@example.invalid'},{id:2,email:'second@example.invalid'}]}},{defineEventHandler:fn=>fn,readBody:async()=>({recipientIds:[1,2]}),getRouterParam:()=>1,createError:opts=>new Error(opts.message)});assert.deepEqual(await m.default({}),{sent:[1]});const x=last();assert.deepEqual(x.bcc,['test@example.invalid','second@example.invalid']);assert.deepEqual(x.attachments,[{filename:'r.xlsx',path:'/private/r.xlsx'}]);assert.doesNotMatch(x.html,/private\/r|second@example/);});
test('actual share handler preserves action and manual-send policy',async()=>{let receipt;const tx={$executeRaw:async()=>{},chatShareMail:{findUnique:async()=>null,count:async()=>0,create:async()=>{}}};const prisma={$transaction:fn=>fn(tx),user:{findFirst:async()=>({email:'test@example.invalid'})},chatShareMail:{update:async({data})=>{receipt=data;}}};const m=service('server/services/chat/share-mail.ts',{'../../utils/prisma':{prisma}});assert.equal(await m.sendShareMail(1,2,3,'Текст\n/shared-item?kind=x&id=42','/shared-item?kind=x&id=42'),'SENT');const x=last();assert.match(x.html,/shared-item\?kind=x&amp;id=42/);assert.doesNotMatch(x.html,/Настроить почтовые уведомления/);assert.equal(receipt.status,'SENT');});
test('actual UPTS worker preserves opt-out before transport, and HTML when allowed',async()=>{let allowed=false;let patch;let checkCount=0;const job={id:'job',actorId:3,recipientId:1,taskId:2,body:'Назначена работа',attempts:1,chatSentAt:new Date(),emailSentAt:null,emailSkippedAt:null};const prisma={uptsNotification:{findMany:async()=>[job],updateMany:async()=>({count:1}),findUniqueOrThrow:async()=>job,update:async({data})=>{if(data.emailSkippedAt||data.emailSentAt)patch=data;}},user:{findUnique:async()=>({email:'test@example.invalid',status:'ACTIVE'})},workTask:{findUnique:async()=>({id:2,assigneeId:1})}};const m=service('server/services/upts-notifications.ts',{'../utils/prisma':{prisma},'../utils/automatic-email':{maySendAutomaticEmail:async()=>{checkCount++;return allowed;}},'./chat/notify':{notifyDialog:async()=>{}},'./chat/validation':{pairKey:()=>''}});const n=sent.length;await m.deliverUptsNotifications();assert.equal(sent.length,n);assert.ok(patch.emailSkippedAt);allowed=true;await m.deliverUptsNotifications();assert.equal(sent.length,n+1);assert.ok(patch.emailSentAt);assert.equal(checkCount,2);assert.match(last().html,/shared-item\?kind=work-task&amp;id=2/);assert.match(last().html,/Настроить почтовые уведомления/);});
