import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSpaceSmtpOptions as options } from '../../server/utils/smtp-options.ts';

const host = 'MSK-ENGMAIL02.corp.avtodor-eng.ru';
const config = { host, port: 2525, secure: false, user: 'test-user', password: 'dummy! #pass' };

test('strict certificate validation by default', () => {
  const o = options(config);
  assert.equal(o.tls.rejectUnauthorized, true);
  assert.equal(o.requireTLS, true);
  assert.equal(o.tls.minVersion, 'TLSv1.2');
});
test('explicit exception for the approved endpoint only', () => {
  const o = options(config, 'true');
  assert.equal(o.tls.rejectUnauthorized, false);
  assert.equal(o.secure, false);
  assert.equal(o.requireTLS, true);
  assert.equal(o.ignoreTLS, false);
  assert.equal(o.opportunisticTLS, false);
  assert.equal(o.authMethod, 'LOGIN');
  assert.deepEqual(o.auth, {user: config.user, pass: config.password});
});
test('disabled exception restores verification', () => assert.equal(options(config,'false').tls.rejectUnauthorized,true));
test('unexpected exception flag does not disable verification', () => {
  for (const flag of ['', 'TRUE', '1', 'yes']) assert.equal(options(config,flag).tls.rejectUnauthorized,true);
});
test('other hosts and IP aliases cannot use exception', () => {
  for (const h of ['mail.avtodor-eng.ru','10.0.18.14','example.test',host+'.example.test'])
    assert.equal(options({...config,host:h},'true').tls.rejectUnauthorized,true);
});
test('port 587 remains strict even with exception enabled', () => assert.equal(options({...config,port:587},'true').tls.rejectUnauthorized,true));
test('implicit TLS always remains strict', () => {
  const o=options({...config,port:465,secure:true},'true');
  assert.equal(o.secure,true); assert.equal(o.requireTLS,false); assert.equal(o.tls.rejectUnauthorized,true);
  assert.equal(options({...config,secure:true},'true').tls.rejectUnauthorized,true);
});
test('string false is not a truthy TLS mode', () => {
  const o=options({...config,port:'2525',secure:'false'},'true');
  assert.equal(o.secure,false); assert.equal(o.port,2525); assert.equal(o.requireTLS,true);
});
test('string true enables implicit TLS', () => assert.equal(options({...config,secure:'true'}).secure,true));
test('incomplete credentials cannot fall back to anonymous SMTP', () => {
  assert.throws(()=>options({...config,password:''}),/SMTP_CREDENTIALS_INCOMPLETE/);
  assert.throws(()=>options({...config,user:''}),/SMTP_CREDENTIALS_INCOMPLETE/);
});
test('no configured credentials means no AUTH, with TLS still required', () => {
  const o=options({...config,user:'',password:''});
  assert.equal('auth' in o,false); assert.equal('authMethod' in o,false); assert.equal(o.requireTLS,true);
});
test('invalid ports and TLS mode fail before connection', () => {
  for (const p of [0,-1,65536,'oops',3.5]) assert.throws(()=>options({...config,port:p}),/SMTP_HOST_OR_PORT_INVALID/);
  assert.throws(()=>options({...config,host:''}),/SMTP_HOST_OR_PORT_INVALID/);
  assert.throws(()=>options({...config,secure:'maybe'}),/SMTP_SECURE_INVALID/);
});
test('defaults are strict with port 587 and mandatory STARTTLS', () => {
  const o=options({host}); assert.equal(o.port,587); assert.equal(o.secure,false); assert.equal(o.requireTLS,true); assert.equal(o.tls.rejectUnauthorized,true);
});
test('preserve service-specific socket timeouts', () => {
  assert.equal(options(config).socketTimeout,15000);
  assert.equal(options(config,undefined,20000).socketTimeout,20000);
  assert.equal(options(config,undefined,30000).socketTimeout,30000);
  assert.equal(options(config).connectionTimeout,10000);
  assert.equal(options(config).greetingTimeout,10000);
});
