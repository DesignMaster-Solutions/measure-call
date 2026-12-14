// Hand-off after the call: SMS job card to the owner; owner replies "OK <when>" and the caller gets the visit by SMS.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { money } from './dialog.js';

// https://www.twilio.com/docs/usage/security : URL + POST params sorted by name, HMAC-SHA1 with the auth token, base64.
export function twilioSignature(url, params, token) {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  return createHmac('sha1', token).update(data, 'utf8').digest('base64');
}

export function validSignature(sig, url, params, token) {
  const want = Buffer.from(twilioSignature(url, params, token));
  const got = Buffer.from(String(sig ?? ''));
  return got.length === want.length && timingSafeEqual(got, want);
}

export function jobCardText(job) {
  const pieces = job.pieces.map((p) => `${p.length} x ${p.width}`).join(', ');
  const range = job.range ? `${money(job.range[0])}-${money(job.range[1])}` : 'no quote';
  return `Measure Call job from ${job.from ?? 'unknown caller'}: ${pieces} in, ${job.material ?? 'no material'}`
    + `, cutouts: ${job.cutouts?.length ? job.cutouts.join(', ') : 'none'}, ${job.sqft} sq ft, ${range}.`
    + ' Reply OK and a day/time (OK Tue 9am) to book the template visit.';
}

// shortcut: remembers only the last job per owner in memory, a restart forgets it; move to a store with >1 call at a time.
export function createHandoff({ owner, line, send }) {
  let job = null;
  return {
    async onJob(j) {
      job = j;
      await send({ to: owner, from: line, body: jobCardText(j) });
    },
    // Returns the reply texted back to the owner, or null for anyone who is not the owner.
    async inbound({ From, Body }) {
      if (From !== owner) return null;
      const m = /^\s*ok\b\s*(.*)$/i.exec(Body ?? '');
      if (!m) return 'Reply OK and a day/time, like OK Tue 9am.';
      if (!m[1].trim()) return 'Which day and time? Reply like OK Tue 9am.';
      if (!job?.from) return 'There is no job waiting for a visit.';
      const range = job.range ? ` Estimate ${money(job.range[0])} to ${money(job.range[1])}; the final price is set at the visit.` : '';
      await send({ to: job.from, from: line, body: `Your countertop template visit is booked for ${m[1].trim()}.${range}` });
      const to = job.from;
      job = null;
      return `Sent to ${to}: visit ${m[1].trim()}.`;
    },
  };
}

export function twilioSender({ sid, token, fetch = globalThis.fetch }) {
  return async ({ to, from, body }) => {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: from, Body: body }).toString(),
    });
    if (!res.ok) throw new Error(`Twilio Messages ${res.status}: ${await res.text()}`);
    return (await res.json()).sid;
  };
}
