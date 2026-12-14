import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimate } from '../src/estimate.js';

// Example sheet for tests only; a shop supplies its own prices/sheet.json.
const sheet = {
  slab: { length_in: 126, width_in: 63, usable: 0.85 },
  materials: { 'group 1 quartz': 65, 'group 2 granite': 80 },
  edges: { eased: 0, bullnose: 18 },
  cutouts: { 'undermount sink': 250, cooktop: 150 },
  minimum_job: 1500,
  range_pct: 10,
};

test('L-shaped kitchen, hand-worked', () => {
  // 120 x 25.5 = 3060 sq in; 96 x 25.5 = 2448 sq in; total 5508 sq in = 38.25 sq ft
  // 38.25 x $65 = $2,486.25 + sink $250 = $2,736.25; +-10% -> $2,462.63..$3,009.88 -> $2,460..$3,010
  const q = estimate({
    pieces: [
      { name: 'perimeter left', length: 120, width: 25.5 },
      { name: 'perimeter right', length: 96, width: 25.5 },
    ],
    material: 'Group 1 Quartz',
    cutouts: ['undermount sink'],
  }, sheet);
  assert.equal(q.sqft, 38.25);
  assert.equal(q.total, 2736.25);
  assert.deepEqual(q.range, [2460, 3010]);
  // usable slab = 126*63*0.85/144 = 46.85 sq ft -> 1 slab
  assert.equal(q.slabs, 1);
});

test('edge profile is priced per linear foot of finished edge', () => {
  // island 72 x 36 = 18 sq ft x $80 = $1,440 -> below minimum, area becomes $1,500
  // bullnose on 2*(72+36) = 216 in = 18 ft x $18 = $324 -> $1,824
  const q = estimate({
    pieces: [{ name: 'island', length: 72, width: 36 }],
    material: 'group 2 granite',
    edge: 'bullnose',
    edge_in: 216,
  }, sheet);
  assert.equal(q.sqft, 18);
  assert.equal(q.total, 1824);
  assert.ok(q.lines.some((l) => l.includes('minimum')));
});

test('slab count rounds up', () => {
  const q = estimate({
    pieces: [{ name: 'big', length: 200, width: 40 }], // 55.56 sq ft
    material: 'group 1 quartz',
  }, sheet);
  assert.equal(q.slabs, 2);
});

test('never quotes outside the sheet', () => {
  assert.throws(() => estimate({ pieces: [{ length: 10, width: 10 }], material: 'marble' }, sheet), /not on the price sheet/);
  assert.throws(() => estimate({ pieces: [{ length: 10, width: 10 }], material: 'group 1 quartz', cutouts: ['farm sink'] }, sheet), /not on the price sheet/);
  assert.throws(() => estimate({ pieces: [{ length: 10, width: 10 }], material: 'group 1 quartz', edge: 'ogee', edge_in: 10 }, sheet), /not on the price sheet/);
});

test('rejects empty or non-positive pieces', () => {
  assert.throws(() => estimate({ pieces: [], material: 'group 1 quartz' }, sheet), /no pieces/);
  assert.throws(() => estimate({ pieces: [{ length: 0, width: 25 }], material: 'group 1 quartz' }, sheet), /positive/);
});
