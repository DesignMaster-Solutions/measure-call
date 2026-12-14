import { test } from 'node:test';
import assert from 'node:assert/strict';
import { twilioSignature, jobCardText, createHandoff, twilioSender } from '../src/sms.js';
import { startServer } from '../src/server.js';

const OWNER = '+15085550199';
const LINE = '+13515298621';
const JOB = {
  callSid: 'CA00', from: '+15085550100', material: 'group 1 quartz', cutouts: ['undermount sink'],
  pieces: [{ length: 120, width: 25.5 }, { length: 96, width: 25.5 }], sqft: 38.25, range: [2460, 3010],
};

test('signature matches the worked example in the Twilio security docs', () => {
  const params = { CallSid: 'CA1234567890ABCDE', Caller: '+14158675310', Digits: '1234',
    From: '+14158675310', To: '+18005551212' };
  assert.equal(twilioSignature('https://example.com/myapp.php?foo=1&bar=2', params, '12345'),
    'L/OH5YylLD5NRKLltdqwSvS0BnU=');
});

test('job card carries caller, pieces, material, cutouts and range in one text', () => {
  const t = jobCardText(JOB);
  for (const s of ['+15085550100', '120 x 25.5', '96 x 25.5', 'group 1 quartz', 'undermount sink', '$2,460-$3,010', 'Reply OK'])
    assert.ok(t.includes(s), s);
});

test('owner gets the card, "OK Tue 9am" texts the caller the visit, strangers are ignored', async () => {
  const sent = [];
  const h = createHandoff({ owner: OWNER, line: LINE, send: async (m) => { sent.push(m); } });
  await h.onJob(JOB);
  assert.equal(sent[0].to, OWNER);
  assert.equal(sent[0].from, LINE);
  assert.equal(await h.inbound({ From: '+19995550000', Body: 'OK Tue 9am' }), null);
  assert.match(await h.inbound({ From: OWNER, Body: 'ok' }), /time/i);
  assert.equal(sent.length, 1);
  assert.match(await h.inbound({ From: OWNER, Body: 'OK Tue 9am' }), /\+15085550100/);
  assert.equal(sent[1].to, '+15085550100');
  assert.match(sent[1].body, /Tue 9am/);
  assert.match(sent[1].body, /\$2,460 to \$3,010/);
  assert.match(await h.inbound({ From: OWNER, Body: 'OK Wed' }), /no job/i);
});

test('sender posts To/From/Body to the Messages API with basic auth', async () => {
  let got;
  const send = twilioSender({ sid: 'AC1', token: 't', fetch: async (url, init) => { got = { url, init }; return { ok: true, json: async () => ({ sid: 'SM1' }) }; } });
  assert.equal(await send({ to: OWNER, from: LINE, body: 'hi' }), 'SM1');
  assert.equal(got.url, 'https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json');
  assert.equal(got.init.headers.Authorization, `Basic ${Buffer.from('AC1:t').toString('base64')}`);
  assert.equal(new URLSearchParams(got.init.body).get('To'), OWNER);
  const bad = twilioSender({ sid: 'AC1', token: 't', fetch: async () => ({ ok: false, status: 400, text: async () => 'nope' }) });
  await assert.rejects(bad({ to: OWNER, from: LINE, body: 'x' }), /400/);
});

test('POST /sms needs a valid X-Twilio-Signature and answers with TwiML', async () => {
  const sent = [];
  const handoff = createHandoff({ owner: OWNER, line: LINE, send: async (m) => { sent.push(m); } });
  await handoff.onJob(JOB);
  const srv = await startServer({ port: 0, sheet: { materials: {}, cutouts: {} }, publicHost: 'example.test', handoff, authToken: 'tok' });
  try {
    const params = { From: OWNER, To: LINE, Body: 'OK Tue 9am' };
    const post = (sig) => fetch(`http://127.0.0.1:${srv.port}/sms`, { method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': sig },
      body: new URLSearchParams(params).toString() });
    assert.equal((await post('forged')).status, 403);
    assert.equal(sent.length, 1);
    const ok = await post(twilioSignature('https://example.test/sms', params, 'tok'));
    assert.equal(ok.status, 200);
    assert.match(await ok.text(), /<Response><Message>.*\+15085550100.*<\/Message><\/Response>/);
    assert.equal(sent[1].to, '+15085550100');
  } finally { await srv.close(); }
});
