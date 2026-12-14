// Twilio side: POST /twiml answers the call with <ConversationRelay>; /relay is its WebSocket.
// Protocol: https://www.twilio.com/docs/voice/conversationrelay/websocket-messages
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { WebSocketServer } from 'ws';
import { createDialog } from './dialog.js';

const KEYS = { 1: 'yes', 2: 'no' }; // keypad answers to the yes/no questions
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function startServer({ port = 8080, sheet, publicHost, onJob = () => {} }) {
  const greeting = createDialog(sheet).greeting;
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url.split('?')[0] === '/twiml') {
      res.writeHead(200, { 'Content-Type': 'text/xml' });
      res.end('<?xml version="1.0" encoding="UTF-8"?><Response><Connect>'
        + `<ConversationRelay url="wss://${xml(publicHost)}/relay" welcomeGreeting="${xml(greeting)}"`
        // Phone-call STT hears spoken digits better; dtmf lets a loud shop answer the read-back on the keypad.
        + ' transcriptionProvider="Deepgram" speechModel="nova-2-phonecall" dtmfDetection="true" />'
        + '</Connect></Response>');
      return;
    }
    res.writeHead(404).end();
  });

  const wss = new WebSocketServer({ server, path: '/relay' });
  wss.on('connection', (ws) => {
    const dialog = createDialog(sheet);
    let call = {};
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (msg.type === 'setup') call = { callSid: msg.callSid, from: msg.from };
      // interrupt: Twilio already stopped the audio; the caller's words arrive in the next prompt.
      let said = msg.type === 'prompt' && msg.last !== false ? msg.voicePrompt : null;
      if (msg.type === 'dtmf') said = KEYS[msg.digit] ?? null;
      if (!said) return;
      ws.send(JSON.stringify({ type: 'text', token: dialog.reply(said).text, last: true }));
      if (dialog.done) {
        const job = { ...call, ...dialog.jobCard() };
        onJob(job);
        ws.send(JSON.stringify({ type: 'end', handoffData: JSON.stringify(job) }));
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(port, () => resolve({
      port: server.address().port,
      close: () => new Promise((r) => { wss.close(); server.close(r); }),
    }));
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sheet = JSON.parse(readFileSync(process.env.PRICE_SHEET ?? 'prices/sheet.json', 'utf8'));
  const host = process.env.PUBLIC_HOST;
  if (!host) throw new Error('set PUBLIC_HOST to the public hostname Twilio reaches (e.g. your tunnel)');
  const srv = await startServer({ port: Number(process.env.PORT ?? 8080), sheet, publicHost: host,
    onJob: (job) => console.log('job card', JSON.stringify(job)) });
  console.log(`listening on ${srv.port}; Twilio voice webhook: https://${host}/twiml`);
}
