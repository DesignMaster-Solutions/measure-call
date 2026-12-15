// Replays one countertop call against the real server, locally: the ConversationRelay WebSocket messages Twilio
// would send, then the owner's "OK" as a signed Twilio webhook. Texts are printed, never sent.
import { readFileSync } from 'node:fs';
import { createDialog } from '../src/dialog.js';
import { startServer } from '../src/server.js';
import { createHandoff, twilioSignature } from '../src/sms.js';

const sheet = JSON.parse(readFileSync(new URL('../prices/sheet.json', import.meta.url), 'utf8'));
const OWNER = '+15085550199';
const LINE = '+13515298621';
const CALLER = '+15085550100';
const TOKEN = 'demo-auth-token';
const HOST = 'demo.local';

// Each step is a spoken prompt or a keypad press, as ConversationRelay delivers them.
const CALL = [
  { say: 'one twenty five by twenty five' }, // misheard: the read-back catches it
  { key: '2' },
  { say: 'one twenty by twenty five and a half' },
  { key: '1' },
  { say: 'yes' },
  { say: 'ninety six by twenty five and a half' },
  { say: 'yeah that is right' },
  { say: 'no that is all' },
  { say: 'the group one quartz' },
  { say: 'yes an undermount' },
  { say: 'no cooktop' },
];
setTimeout(() => { console.error('demo stalled: the dialog asked something the script does not answer'); process.exit(1); }, 10000).unref();

const line = (who, text) => console.log(`${who.padEnd(7)}${text}`);
// The job card goes out as the call ends; hold it until the agent's last line is printed so the transcript reads in order.
const held = [];
let hold = true;
const handoff = createHandoff({ owner: OWNER, line: LINE, send: async ({ to, body }) => {
  const print = () => line(to === OWNER ? 'SMS to owner' : 'SMS to caller', ` ${to}: ${body}`);
  if (hold) held.push(print); else print();
} });
const srv = await startServer({ port: 0, sheet, publicHost: HOST, handoff, authToken: TOKEN });

try {
  console.log('Measure Call, local replay: no phone call and no SMS leave this machine.\n');
  line('AGENT', createDialog(sheet).greeting);
  const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/relay`);
  const inbox = [];
  let wake = () => {};
  ws.onmessage = (e) => { inbox.push(JSON.parse(e.data)); wake(); };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const next = async () => {
    while (!inbox.length) await new Promise((r) => { wake = r; });
    return inbox.shift();
  };
  ws.send(JSON.stringify({ type: 'setup', callSid: 'CADEMO', from: CALLER, customParameters: {} }));
  for (const step of CALL) {
    if (step.key) {
      line('CALLER', `[keypad ${step.key}]`);
      ws.send(JSON.stringify({ type: 'dtmf', digit: step.key }));
    } else {
      line('CALLER', step.say);
      ws.send(JSON.stringify({ type: 'prompt', voicePrompt: step.say, lang: 'en-US', last: true }));
    }
    line('AGENT', (await next()).token);
  }
  const end = await next();
  if (end.type !== 'end') throw new Error(`call did not end: ${JSON.stringify(end)}`);
  ws.close();
  await new Promise((r) => setImmediate(r));
  hold = false;
  held.forEach((p) => p());

  console.log('');
  const params = { From: OWNER, To: LINE, Body: 'OK Tue 9am' };
  line('OWNER', params.Body);
  const res = await fetch(`http://127.0.0.1:${srv.port}/sms`, { method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded',
      'X-Twilio-Signature': twilioSignature(`https://${HOST}/sms`, params, TOKEN) },
    body: new URLSearchParams(params).toString() });
  const twiml = await res.text();
  line('', `POST /sms (signed like Twilio) -> ${res.status}, reply to owner: ${/<Message>(.*)<\/Message>/.exec(twiml)?.[1] ?? 'none'}`);
} finally {
  await srv.close();
}
