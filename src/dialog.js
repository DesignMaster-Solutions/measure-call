// One phone call as a small state machine: measurements with read-back, material, cutouts, quote.
// Every number that reaches the estimate was read back and confirmed by the caller.
import { parseDimensions, readBack } from './dimensions.js';
import { estimate } from './estimate.js';

const YES = /\b(yes|yeah|yep|yup|correct|right|sure|ok|okay)\b/i;
const NO = /\b(no|nope|nah|wrong|not)\b/i;
const DIGITS = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
const words = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
  .map((w) => DIGITS[w] ?? w);
export const money = (n) => `$${n.toLocaleString('en-US')}`;
const ASK_DIMS = 'Give me the length by the depth in inches, like one twenty by twenty five and a half.';

export function createDialog(sheet) {
  const pieces = [];
  const cutouts = [];
  const cutoutNames = Object.keys(sheet.cutouts ?? {});
  let state = 'dims';
  let pending = null;
  let material = null;
  let cutoutIdx = 0;
  let quote = null;

  const confirmDims = (dims) => {
    pending = dims;
    state = 'confirm';
    return `I have ${readBack(dims.length)} by ${readBack(dims.width)}. Is that right? Say yes or no, or press 1 for yes, 2 for no.`;
  };
  const askCutout = () => {
    if (cutoutIdx >= cutoutNames.length) return finish();
    state = 'cutout';
    return `Do you need a ${cutoutNames[cutoutIdx]} cutout?`;
  };
  const finish = () => {
    quote = estimate({ pieces, material, cutouts }, sheet);
    state = 'done';
    return `That is ${quote.sqft} square feet of ${material}. The estimate is ${money(quote.range[0])} to ${money(quote.range[1])}. `
      + 'The final price is set at the template visit. The owner will text you to book it. Thanks for calling.';
  };

  function step(said) {
    const dims = parseDimensions(said);
    switch (state) {
      case 'dims':
        return dims ? confirmDims(dims) : `Sorry, I did not catch that. ${ASK_DIMS}`;
      case 'confirm':
        if (dims) return confirmDims(dims); // "no, I mean ninety six by ..." corrects in one breath
        if (NO.test(said)) { state = 'dims'; return `Okay, say that measurement again. ${ASK_DIMS}`; }
        if (YES.test(said)) {
          pieces.push({ name: `piece ${pieces.length + 1}`, ...pending });
          pending = null;
          state = 'more';
          return 'Got it. Is there another piece, like an island or a backsplash?';
        }
        return 'Is that measurement right, yes or no?';
      case 'more':
        if (dims) return confirmDims(dims);
        if (NO.test(said)) {
          state = 'material';
          return `Which material: ${Object.keys(sheet.materials).join(', or ')}?`;
        }
        if (YES.test(said)) { state = 'dims'; return `Go ahead with the next measurement. ${ASK_DIMS}`; }
        return 'Is there another piece, yes or no?';
      case 'material': {
        const heard = new Set(words(said));
        const hit = Object.keys(sheet.materials).find((m) => words(m).every((w) => heard.has(w)));
        if (!hit) return `I can quote ${Object.keys(sheet.materials).join(', or ')}. Which one?`;
        material = hit;
        return askCutout();
      }
      case 'cutout':
        if (YES.test(said)) cutouts.push(cutoutNames[cutoutIdx]);
        else if (!NO.test(said)) return `Do you need a ${cutoutNames[cutoutIdx]} cutout, yes or no?`;
        cutoutIdx += 1;
        return askCutout();
      default:
        return 'Thanks for calling.';
    }
  }

  return {
    greeting: `Thanks for calling. I can take your countertop measurements and give you a price range. ${ASK_DIMS}`,
    reply: (said) => ({ text: step(said) }),
    get done() { return state === 'done'; },
    jobCard: () => ({ pieces, material, cutouts, range: quote?.range ?? null, sqft: quote?.sqft ?? null }),
  };
}
