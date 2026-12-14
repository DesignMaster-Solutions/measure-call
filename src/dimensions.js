// Turns a transcribed tape-measure reading into inches, and inches back into words for the read-back.

const ONES = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const PARTS = { quarter: 4, quarters: 4, eighth: 8, eighths: 8, sixteenth: 16, sixteenths: 16 };
const FEET = new Set(['feet', 'foot', 'ft', "'"]);
const INCHES = new Set(['inches', 'inch', 'in', '"']);
const CORRECTION = /\b(?:no,?\s*i mean|i mean|sorry|actually|make that)\b/;

function tokens(text) {
  return String(text).toLowerCase()
    .replace(/[’′]/g, "'").replace(/[“”″]/g, '"')
    .replace(/(['"])/g, ' $1 ')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/[,;?!]/g, ' ')
    .replace(/\.(?!\d)/g, ' ') // phone STT ends each answer with a period
    .replace(/(?<=[a-z])-(?=[a-z])/g, ' ')
    .split(/\s+/).filter(Boolean);
}

// Value of a run of number tokens, or null when it holds no number.
function numberOf(toks) {
  const groups = [];
  let cur = null;
  let frac = 0;
  let prev = '';
  const flush = () => { if (cur !== null) groups.push(cur); cur = null; };
  for (const t of toks) {
    if (/^\d+(\.\d+)?$/.test(t)) { flush(); groups.push(Number(t)); }
    else if (/^\d+\/\d+$/.test(t)) { const [n, d] = t.split('/').map(Number); if (d) frac += n / d; }
    else if (t in ONES) {
      if (cur !== null && cur >= 20 && cur % 10 === 0) cur += ONES[t];
      else { flush(); cur = ONES[t]; }
    } else if (t in TEENS || t in TENS) {
      const v = TEENS[t] ?? TENS[t];
      if (cur !== null && cur >= 100 && cur % 100 === 0) cur += v;
      else { flush(); cur = v; }
    } else if (t === 'hundred') cur = (cur ?? 1) * 100;
    else if (t === 'half' || t === 'halves') frac += 0.5;
    else if (t in PARTS) {
      // "three quarters": the ones-word just before is the numerator, not inches.
      let num = 1;
      if (prev in ONES && cur !== null && cur < 10) { num = cur; cur = null; }
      frac += num / PARTS[t];
    }
    prev = t;
  }
  flush();
  if (groups.length === 0) return frac > 0 ? frac : null;
  if (groups.length === 1) return groups[0] + frac;
  // "one twenty" = 120: a single digit read before a two-digit group.
  if (groups.length === 2 && groups[0] < 10 && groups[1] >= 10 && groups[1] < 100) {
    return groups[0] * 100 + groups[1] + frac;
  }
  // "one oh eight" = 108: three single digits read one by one.
  if (groups.length === 3 && groups.every((g) => Number.isInteger(g) && g < 10)) {
    return groups[0] * 100 + groups[1] * 10 + groups[2] + frac;
  }
  return null;
}

export function parseLength(text) {
  let total = 0;
  let found = false;
  let buf = [];
  for (const t of tokens(text)) {
    if (FEET.has(t) || INCHES.has(t)) {
      const v = numberOf(buf);
      if (v === null) return null;
      total += FEET.has(t) ? v * 12 : v;
      found = true;
      buf = [];
    } else buf.push(t);
  }
  const rest = numberOf(buf); // a bare number, or what follows "feet", is inches
  if (rest !== null) { total += rest; found = true; }
  return found ? total : null;
}

export function parseDimensions(text) {
  const sides = String(text).toLowerCase().split(/\s+(?:by|x|times)\s+|(?<=\d)\s*x\s*(?=\d)/);
  if (sides.length !== 2) return null;
  const [length, width] = sides.map((s) => {
    const kept = s.split(CORRECTION).map((p) => p.trim()).filter(Boolean).pop() ?? '';
    return parseLength(kept);
  });
  return length === null || width === null ? null : { length, width };
}

function fractionWords(f) {
  const sixteenths = Math.round(f * 16);
  if (sixteenths === 8) return 'a half';
  if (sixteenths === 4) return 'a quarter';
  if (sixteenths === 12) return 'three quarters';
  let n = sixteenths;
  let d = 16;
  while (n % 2 === 0 && d > 1) { n /= 2; d /= 2; }
  return `${n}/${d}`;
}

export function readBack(inches) {
  const sixteenths = Math.round(inches * 16);
  const feet = Math.floor(sixteenths / 192);
  const restSixteenths = sixteenths - feet * 192;
  const whole = Math.floor(restSixteenths / 16);
  const frac = (restSixteenths % 16) / 16;
  const out = [];
  if (feet) out.push(`${feet} ${feet === 1 ? 'foot' : 'feet'}`);
  if (whole && frac) out.push(`${whole} and ${fractionWords(frac)} inches`);
  else if (whole) out.push(`${whole} ${whole === 1 ? 'inch' : 'inches'}`);
  else if (frac) out.push(`${feet ? 'and ' : ''}${fractionWords(frac)} of an inch`);
  return out.length ? out.join(' ') : '0 inches';
}
