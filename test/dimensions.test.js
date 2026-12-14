import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLength, parseDimensions, readBack } from '../src/dimensions.js';

// Phrasings as a speech-to-text engine transcribes a caller reading a tape measure.
const lengths = [
  ['120', 120],
  ['25.5', 25.5],
  ['25 1/2', 25.5],
  ['one twenty', 120],
  ['one hundred twenty', 120],
  ['twenty five and a half', 25.5],
  ['twenty-five and a quarter', 25.25],
  ['36 and three quarters', 36.75],
  ['ten feet', 120],
  ["10'", 120],
  ['2 feet 1 and a half inches', 25.5],
  ['two foot one and a half', 25.5],
  ['8 ft 4 in', 100],
  ['30 inches', 30],
  ['25 1/2"', 25.5],
  ['five eighths', 0.625],
];

for (const [spoken, inches] of lengths) {
  test(`parseLength("${spoken}") = ${inches}`, () => {
    assert.equal(parseLength(spoken), inches);
  });
}

test('parseLength rejects text without a number', () => {
  assert.equal(parseLength('about the size of my fridge'), null);
  assert.equal(parseLength(''), null);
});

test('parseDimensions splits on "by" and "x"', () => {
  assert.deepEqual(parseDimensions('one twenty by twenty five and a half'), { length: 120, width: 25.5 });
  assert.deepEqual(parseDimensions('96 x 25 1/2'), { length: 96, width: 25.5 });
  assert.deepEqual(parseDimensions('ten feet by two feet one and a half inches'), { length: 120, width: 25.5 });
});

test('parseDimensions keeps the last correction ("no, I mean")', () => {
  assert.deepEqual(parseDimensions('one twenty five, no I mean one twenty, by twenty six'), { length: 120, width: 26 });
});

test('parseDimensions returns null when a side is missing', () => {
  assert.equal(parseDimensions('one twenty'), null);
  assert.equal(parseDimensions('by twenty six'), null);
});

test('readBack says the number in feet and inches, a different form from the caller', () => {
  assert.equal(readBack(120), '10 feet');
  assert.equal(readBack(25.5), '2 feet 1 and a half inches');
  assert.equal(readBack(36.75), '3 feet and three quarters of an inch');
  assert.equal(readBack(8), '8 inches');
  assert.equal(readBack(100.25), '8 feet 4 and a quarter inches');
});

test('phone-call transcripts end with a period and still parse (bench/spoken.sh)', () => {
  assert.deepEqual(parseDimensions('96 by 26.'), { length: 96, width: 26 });
  assert.deepEqual(parseDimensions('120 by 25 and a half.'), { length: 120, width: 25.5 });
  assert.deepEqual(parseDimensions('14 feet by 2 feet.'), { length: 168, width: 24 });
  assert.deepEqual(parseDimensions('84 by 25. No I mean 26.'), { length: 84, width: 26 });
  assert.deepEqual(parseDimensions('72.5 by 36.'), { length: 72.5, width: 36 });
});

test('"one oh eight" is 108, the way shops read three-digit lengths', () => {
  assert.deepEqual(parseDimensions('one oh eight by thirty eight'), { length: 108, width: 38 });
});
