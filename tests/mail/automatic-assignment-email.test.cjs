const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.resolve(__dirname, '../../server/services/diagnostic/assignment-mail.ts'), 'utf8');
const result = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal(result.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);

// The actual patched worker is executed. Only database operations, recipient
// resolution and SMTP are mocked; no real messages or database writes occur.
async function scenario(options={}) {
  let enabled=options.enabled??true;
  const reason=options.reason??'assigned';
  const token=reason==='assigned'?'7':'2026-12-03';
  const job={id:12,kind:'contract',work_id:24,employee:19,reason,token,state:'pending',detail:null};
  const work={id:24,kind:'contract',executor:'Employee',employee:19,assigned_version:7,finish:'2026-12-03',name:'Test work',number:'D-1',automatic:false,due:true,...options.work};
  const user={id:19,login:'test',fullName:'Employee',email:'employee@example.invalid',status:'ACTIVE',authType:'DOMAIN',...options.user};
  const sent=[],checked=[],writes=[];
  const stringify=(parts,values)=>parts.reduce((s,p,i)=>s+p+(i<values.length?String(values[i]):''),'');
  const prisma={
    user:{findMany:async()=>[user]},
    $queryRaw:async(parts,...values)=>{
      const query=stringify(parts,values);
      if(query.startsWith('SELECT id FROM odis.mail'))return job.state==='pending'?[{id:job.id}]:[];
      if(query.startsWith('UPDATE odis.mail SET state=\'sending\'')) {
        if(job.state!=='pending'||job.deferred)return [];
        job.state='sending';return [{...job}];
      }
      if(query.includes('AND NOT w.automatic'))return []; // no extra discovered jobs
      if(query.includes('AND w.kind='))return options.missingWork?[]:[work];
      throw Error('Unexpected SQL: '+query);
    },
    $executeRaw:async(parts,...values)=>{
      const query=stringify(parts,values);
      if(query.startsWith('UPDATE odis.mail SET state=\'unknown\''))return 0;
      if(parts[0]==='UPDATE odis.mail SET state='){
        assert.equal(job.state,'sending');assert.equal(values[2],job.id);
        [job.state,job.detail]=values;job.deferred=true;writes.push(job.state);return 1;
      }
      throw Error('Unexpected write: '+query);
    }
  };
  const send=async(payload)=>{sent.push(payload);if(options.smtpError)throw options.smtpError;return 'smtp-id';};
  const modules={
    '@prisma/client':{Prisma:{sql:(parts,...v)=>stringify(parts,v),join:(v)=>v.join(',')}},
    '../../utils/prisma':{prisma},
    '../../../shared/utils/diagnostic-calendar':{calendarResolver:()=>()=>({ids:[19]})},
    '../../../shared/utils/diagnostic-trips':{tripDateLabel:v=>v},
    '../../utils/diagnostic-trip-mail':{sendDiagnosticTripMail:send},
    '../../utils/automatic-email':{maySendAutomaticEmail:async(id)=>{checked.push(id);if(options.dbError)throw Error('DB unavailable');return enabled;}}
  };
  const m={exports:{}};
  new Function('require','module','exports',result.outputText)(id=>{assert.ok(Object.hasOwn(modules,id),id);return modules[id];},m,m.exports);
  await m.exports.processWorkMail(false);
  if(options.reenable){enabled=true;job.deferred=false;await m.exports.processWorkMail(false);}
  return {job,sent,checked,writes};
}
for(const reason of ['assigned','due']){
  test(`${reason}: disabled email is cancelled before SMTP and not sent after opt-in`,async()=>{
    const r=await scenario({enabled:false,reason,reenable:true});
    assert.equal(r.job.state,'cancelled');assert.match(r.job.detail,/отключены получателем/);assert.deepEqual(r.sent,[]);assert.deepEqual(r.checked,[19]);assert.deepEqual(r.writes,['cancelled']);
  });
  test(`${reason}: enabled email retains original delivery and payload`,async()=>{
    const r=await scenario({reason});assert.equal(r.job.state,'sent');assert.equal(r.job.detail,'smtp-id');assert.deepEqual(r.checked,[19]);assert.equal(r.sent.length,1);assert.equal(r.sent[0].source,'work');assert.equal(r.sent[0].email,'employee@example.invalid');assert.match(r.sent[0].subject,reason==='assigned'?/Назначена работа/:/Подходит срок работы/);
  });
}
test('preferences DB failure keeps the normal pending retry without SMTP',async()=>{
  const r=await scenario({dbError:true});assert.equal(r.job.state,'pending');assert.match(r.job.detail,/прочитать настройки/);assert.deepEqual(r.sent,[]);
});
test('stale assignment remains cancelled without reading preferences',async()=>{
  const r=await scenario({work:{assigned_version:8}});assert.equal(r.job.state,'cancelled');assert.deepEqual(r.checked,[]);assert.deepEqual(r.sent,[]);
});
test('missing email keeps existing pending behavior for opted-in recipients',async()=>{
  const r=await scenario({user:{email:null}});assert.equal(r.job.state,'pending');assert.equal(r.job.detail,'Не указан адрес сотрудника');assert.deepEqual(r.sent,[]);
});
test('explicit SMTP rejection preserves existing retry status',async()=>{
  const r=await scenario({smtpError:Object.assign(Error('SMTP'),{code:'EAUTH'})});assert.equal(r.job.state,'pending');assert.equal(r.sent.length,1);
});
test('ambiguous SMTP outcome preserves unknown status',async()=>{
  const r=await scenario({smtpError:Error('SMTP disconnected')});assert.equal(r.job.state,'unknown');assert.equal(r.sent.length,1);
});
