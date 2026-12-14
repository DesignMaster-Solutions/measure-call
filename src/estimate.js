// Prices a job from the shop's own price sheet. Money is kept in cents; the model never does this math.

function lookup(table, name, what) {
  const key = String(name ?? '').trim().toLowerCase();
  const hit = Object.entries(table ?? {}).find(([k]) => k.toLowerCase() === key);
  if (!hit) throw new Error(`${what} "${name}" is not on the price sheet`);
  return hit[1];
}

const usd = (cents) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function estimate({ pieces, material, cutouts = [], edge, edge_in = 0 }, sheet) {
  if (!pieces?.length) throw new Error('no pieces to price');
  for (const p of pieces) {
    if (!(p.length > 0 && p.width > 0 && Number.isFinite(p.length) && Number.isFinite(p.width))) {
      throw new Error('piece dimensions must be positive numbers');
    }
  }
  const perSqft = lookup(sheet.materials, material, 'Material');
  const sqIn = pieces.reduce((s, p) => s + p.length * p.width, 0);
  const sqft = Math.round((sqIn / 144) * 100) / 100;
  const lines = [];

  let cents = Math.round((sqIn * perSqft * 100) / 144);
  lines.push(`${sqft} sq ft of ${material} at $${perSqft}/sq ft = ${usd(cents)}`);
  if (cents < sheet.minimum_job * 100) {
    cents = sheet.minimum_job * 100;
    lines.push(`shop minimum applies: ${usd(cents)}`);
  }
  if (edge) {
    const perFt = lookup(sheet.edges, edge, 'Edge');
    const edgeCents = Math.round((edge_in / 12) * perFt * 100);
    cents += edgeCents;
    lines.push(`${edge} edge, ${Math.round((edge_in / 12) * 10) / 10} ft = ${usd(edgeCents)}`);
  }
  for (const c of cutouts) {
    const price = lookup(sheet.cutouts, c, 'Cutout');
    cents += price * 100;
    lines.push(`${c} cutout = ${usd(price * 100)}`);
  }

  const pct = sheet.range_pct ?? 10;
  const range = [100 - pct, 100 + pct].map((k) => Math.round((cents * k) / 100 / 1000) * 10);
  const slabSqft = (sheet.slab.length_in * sheet.slab.width_in * (sheet.slab.usable ?? 1)) / 144;
  const slabs = Math.ceil(sqft / slabSqft - 1e-9);
  lines.push(`estimate ${usd(range[0] * 100)} to ${usd(range[1] * 100)}, ${slabs} slab${slabs === 1 ? '' : 's'}; final price after template`);

  return { sqft, total: cents / 100, range, slabs, lines };
}
