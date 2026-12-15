import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

// `npm run demo` is what a judge without a Twilio account runs: the whole call and both texts, no network.
test('npm run demo replays the call, the keypad fix, the quote and both texts', async () => {
  const { stdout } = await promisify(execFile)('node', ['demo/call.mjs'], { timeout: 20000 });
  const order = [
    /AGENT +.*measurement/i,
    /CALLER +one twenty five by twenty five/,
    /AGENT +.*10 feet 5 inches.*press 1 for yes/i,
    /CALLER +\[keypad 2\]/,
    /AGENT +.*again/i,
    /AGENT +.*\$2,460 to \$3,010/,
    /SMS to owner .*120 x 25\.5, 96 x 25\.5.*\$2,460-\$3,010/,
    /OWNER +OK Tue 9am/,
    /SMS to caller .*booked for Tue 9am/,
    /POST \/sms .*200/,
  ];
  let at = 0;
  for (const re of order) {
    const i = stdout.slice(at).search(re);
    assert.ok(i >= 0, `missing, or out of order: ${re}\n---\n${stdout}`);
    at += i;
  }
  assert.match(stdout, /no phone call and no SMS leave this machine/i);
});
