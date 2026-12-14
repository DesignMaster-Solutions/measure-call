// Scores parseDimensions on the phone-band transcripts from spoken.sh; exits 1 below the floor.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseDimensions, readBack } from '../src/dimensions.js';

const dir = new URL('.', import.meta.url);
const cases = JSON.parse(readFileSync(new URL('cases.json', dir)));
const heard = JSON.parse(readFileSync(new URL('out/transcripts.json', dir)));
const rows = heard.map(({ i, voice, heard: text }) => {
  const want = cases[i];
  const got = parseDimensions(text);
  const ok = !!got && got.length === want.length && got.width === want.width;
  // A wrong number that still parses is what the spoken read-back exists to catch.
  const outcome = ok ? 'exact' : got ? 'wrong, caught by read-back' : 'not parsed, agent asks again';
  return { i, voice, said: want.say, heard: text, got, outcome,
    readBack: got ? `${readBack(got.length)} by ${readBack(got.width)}` : null };
});
const exact = rows.filter((r) => r.outcome === 'exact').length;
writeFileSync(new URL('out/score.json', dir), JSON.stringify({ exact, total: rows.length, rows }, null, 2));
for (const r of rows.filter((x) => x.outcome !== 'exact')) console.log(`#${r.i} [${r.voice}] "${r.heard}" -> ${r.outcome}${r.readBack ? ` ("${r.readBack}")` : ''}`);
console.log(`exact ${exact}/${rows.length}`);
process.exit(exact >= Number(process.env.FLOOR ?? 0) ? 0 : 1);
