import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDialog } from '../src/dialog.js';
import { startServer } from '../src/server.js';

const sheet = {
  slab: { length_in: 126, width_in: 63, usable: 0.85 },
  materials: { 'group 1 quartz': 65, 'group 2 granite': 80 },
  edges: { eased: 0 },
  cutouts: { 'undermount sink': 250 },
  minimum_job: 1500,
  range_pct: 10,
};

// Same L-shaped kitchen as estimate.test.js, now taken by voice: $2,460 to $3,010.
const KITCHEN = [
  ['one twenty by twenty five and a half', /10 feet by 2 feet 1 and a half inches/],
  ['yes', /another piece/i],
  ['yes', /measurement/i],
  ['ninety six by twenty five and a half', /8 feet by 2 feet 1 and a half inches/],
  ['yeah that is right', /another piece/i],
  ['no that is all', /material/i],
  ['the group one quartz', /sink/i],
  ['yes an undermount', /\$2,460 to \$3,010/],
];

test('dialog takes a kitchen by voice and quotes from the sheet', () => {
  const d = createDialog(sheet);
  assert.match(d.greeting, /measurement/i);
  for (const [said, expect] of KITCHEN) assert.match(d.reply(said).text, expect, said);
  const card = d.jobCard();
  assert.deepEqual(card.pieces.map((p) => [p.length, p.width]), [[120, 25.5], [96, 25.5]]);
  assert.deepEqual(card.range, [2460, 3010]);
  assert.equal(d.done, true);
});

test('a "no" on the read-back keeps the number out of the estimate', () => {
  const d = createDialog(sheet);
  assert.match(d.reply('one twenty five by twenty five').text, /10 feet 5 inches/);
  assert.match(d.reply('no').text, /again/i);
  assert.match(d.reply('one twenty by twenty five and a half').text, /10 feet by/);
  d.reply('yes');
  assert.equal(d.jobCard().pieces.length, 1);
  assert.equal(d.jobCard().pieces[0].length, 120);
});

test('"no, ninety six" corrects in the same breath', () => {
  const d = createDialog(sheet);
  d.reply('one twenty by twenty five and a half');
  assert.match(d.reply('no I mean ninety six by twenty five and a half').text, /8 feet by/);
});

test('unparsed numbers and unknown materials are asked again, never guessed', () => {
  const d = createDialog(sheet);
  assert.match(d.reply('about the size of a door').text, /length by the depth/i);
  d.reply('seventy two by thirty six'); d.reply('yes'); d.reply('no');
  assert.match(d.reply('marble please').text, /group 1 quartz.*group 2 granite/i);
});

test('server speaks ConversationRelay over a real WebSocket', async () => {
  const srv = await startServer({ port: 0, sheet, publicHost: 'example.test' });
  try {
    const twiml = await (await fetch(`http://127.0.0.1:${srv.port}/twiml`, { method: 'POST' })).text();
    assert.match(twiml, /<ConversationRelay url="wss:\/\/example\.test\/relay" welcomeGreeting="[^"]*measurement/);

    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/relay`);
    const inbox = [];
    let wake = () => {};
    ws.onmessage = (e) => { inbox.push(JSON.parse(e.data)); wake(); };
    await new Promise((r) => { ws.onopen = r; });
    const next = async () => {
      while (!inbox.length) await new Promise((r) => { wake = r; });
      return inbox.shift();
    };
    ws.send(JSON.stringify({ type: 'setup', callSid: 'CA00', from: '+15085550100', customParameters: {} }));
    for (const [said, expect] of KITCHEN) {
      ws.send(JSON.stringify({ type: 'interrupt', utteranceUntilInterrupt: 'Is that', durationUntilInterruptMs: 400 }));
      ws.send(JSON.stringify({ type: 'prompt', voicePrompt: said, lang: 'en-US', last: true }));
      const m = await next();
      assert.equal(m.type, 'text');
      assert.equal(m.last, true);
      assert.match(m.token, expect, said);
    }
    const end = await next();
    assert.equal(end.type, 'end');
    const card = JSON.parse(end.handoffData);
    assert.equal(card.from, '+15085550100');
    assert.deepEqual(card.range, [2460, 3010]);
    ws.close();
  } finally {
    await srv.close();
  }
});

// A shop floor is loud: the read-back must also take the keypad, and the
// recognizer must be the phone-call model that hears digits well.
test('keypad 1/2 answers the read-back and other keys are ignored', async () => {
  const srv = await startServer({ port: 0, sheet, publicHost: 'example.test' });
  try {
    const twiml = await (await fetch(`http://127.0.0.1:${srv.port}/twiml`, { method: 'POST' })).text();
    assert.match(twiml, /transcriptionProvider="Deepgram"/);
    assert.match(twiml, /speechModel="nova-2-phonecall"/);
    assert.match(twiml, /dtmfDetection="true" \/><\/Connect><\/Response>$/);

    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/relay`);
    const inbox = [];
    let wake = () => {};
    ws.onmessage = (e) => { inbox.push(JSON.parse(e.data)); wake(); };
    await new Promise((r) => { ws.onopen = r; });
    const next = async () => {
      while (!inbox.length) await new Promise((r) => { wake = r; });
      return inbox.shift();
    };
    const say = (voicePrompt) => ws.send(JSON.stringify({ type: 'prompt', voicePrompt, lang: 'en-US', last: true }));
    const press = (digit) => ws.send(JSON.stringify({ type: 'dtmf', digit }));
    ws.send(JSON.stringify({ type: 'setup', callSid: 'CA01', from: '+15085550101', customParameters: {} }));

    say('one twenty five by twenty five');
    assert.match((await next()).token, /press 1 for yes/i);
    press('2'); // wrong number: keypad "no" keeps it out
    assert.match((await next()).token, /again/i);
    say('one twenty by twenty five and a half');
    await next();
    press('9'); // not an answer: ignored, no reply
    press('1');
    assert.match((await next()).token, /another piece/i);
    press('2');
    assert.match((await next()).token, /material/i);
    say('group one quartz');
    await next();
    press('1');
    const quote = await next();
    assert.match(quote.token, /square feet/);
    const card = JSON.parse((await next()).handoffData);
    assert.deepEqual(card.pieces.map((p) => [p.length, p.width]), [[120, 25.5]]);
    ws.close();
  } finally {
    await srv.close();
  }
});
