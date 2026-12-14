# Measure Call

**A countertop shop owner is cutting stone when the phone rings. The homeowner who calls wants a price, hears voicemail, and calls the next shop.** Measure Call answers that call, takes the kitchen measurements by voice, reads them back until the caller confirms, gives a price range from the shop's own price sheet, books the template visit, and texts the owner a job card.

Entry for the [Twilio Voice AI Hackathon](https://twilio.devpost.com/) (Track 1: The Voice AI Agent). Built by Design Master Solutions LLC, a web agency that builds sites for small trade businesses in Massachusetts, including countertop fabricators.

## Status

Built inside the Submission Period (Dec 1, 2026 - Jan 25, 2027), as the official rules require.

- Done: the number side, in plain Node. `src/dimensions.js` turns a transcribed tape-measure reading into inches ("one twenty by twenty five and a half", "2 feet 1 and a half inches", "no I mean" corrections) and says it back in a different form for the read-back. `src/estimate.js` prices the pieces from the shop sheet in cents, with minimum job, edge per linear foot, cutouts, slab count and a rounded range, and refuses anything not on the sheet.
- Done: the call. `src/dialog.js` runs the call as a state machine (measurement, read-back, yes/no or correction, next piece, material from the sheet, each cutout, quote) and no number reaches the estimate without a spoken yes. `src/server.js` answers `POST /twiml` with `<ConversationRelay>` and speaks its WebSocket protocol on `/relay` (setup, prompt, interrupt in; text and end with the job card as `handoffData` out). The call listens with Deepgram `nova-2-phonecall`, the phone-call model, and sends keypad presses (`dtmfDetection`), so a caller next to a running saw can confirm each read-back with 1 or 2; `test/relay.test.js` drives that over a real WebSocket.
- Tests: `npm test` runs 31 cases, including two quotes worked by hand and a full kitchen call driven over a real WebSocket with the ConversationRelay message shapes.
- Done: the line. A Twilio account and a Massachusetts number (+1 351-529-8621) exist for the agent. The account is still a trial, so it only talks to verified numbers and ConversationRelay needs the upgrade and onboarding; judges can call once that is done.
- Next: point the number at `/twiml` for the first live call and measure the latency per turn, then the SMS job card to the owner.

## Run it

```
npm install
PUBLIC_HOST=<your public hostname> node src/server.js   # PORT defaults to 8080
```

Point the Twilio number's voice webhook (HTTP POST) at `https://<PUBLIC_HOST>/twiml`. Prices come from `prices/sheet.json` (or `PRICE_SHEET`).

## Why this is not a generic phone bot

Twilio ConversationRelay handles speech recognition, text-to-speech and turn-taking. What breaks a quoting call is the numbers: "one-twenty by twenty-five and a half" misheard as 125 by 25 is a wrong quote and a lost job. Measure Call adds:

1. **Read-back loop for every dimension.** Each number is repeated in a different form ("10 feet by 2 feet 1 and a half inches") and only enters the estimate after a spoken yes, or 1 on the keypad when the shop is too loud to talk (2 is no). Barge-in during the read-back corrects one value, not the whole list.
2. **Square-foot math the caller can follow.** Pieces add up live (island, perimeter runs, backsplash), slab count and seams come from the shop's slab size, and the caller hears the total before the price.
3. **The shop's price sheet, not a guess.** Price per square foot by material group, edge and cutout add-ons, minimum job size: a JSON file the owner edits. The agent never quotes outside it and says the template visit fixes the final number.
4. **Hand-off the owner can act on from a job site.** An SMS job card with caller, address, pieces and dimensions, material, range and visit slot. Reply `OK` confirms the slot to the caller by SMS.

## Planned stack

- Twilio phone number + ConversationRelay (WebSocket) for the live call
- Node.js server: dialog state, read-back, estimate engine (pure functions, unit-tested)
- An LLM for intent and free-form answers; numbers and prices are computed in code, never by the model
- Twilio Messaging for the job card

## How we will measure it

- **Dimension capture:** a fixed set of spoken measurement phrasings (fractions, feet-and-inches, "and a half", corrections mid-sentence) run through the live call path; we publish how many reach the estimate correct on the first try and after read-back.
- **Estimate engine:** unit tests against hand-worked quotes from a real price sheet.
- **Latency:** time from end of caller speech to first agent audio, measured on real calls.

Only numbers we measure go in the submission.

## Judges can call

A public phone number will be listed here and on Devpost once the agent is live.

## License

MIT
