# PLUG — plug your money leaks

**Your money is leaking. PLUG finds it, proves it, and plugs it — with your approval.**

A personal money-leak guardian that lives on a Fly.io Sprite. Everyone has
them: the gym membership nobody uses, two cloud subscriptions for one
household, the internet bill that quietly rose, the trial about to convert,
eighteen small coffee charges that added up to real money. PLUG patrols your
transactions, proves every leak with evidence, prepares the exact action to
plug it, and waits for your approval. Nothing moves without you.

Built by **yuww369** for Fly.io Hackmas 2026. Lightweight by design:
zero-dependency Node.js, deterministic engine, answers in seconds on a
CPU-only Sprite.

## What it does

- **Leak engine** — forgotten subscriptions, duplicate services, quiet price
  increases, utility bill spikes vs your own history, small recurring charges
  that bloat, high-interest card charges, free trials about to convert.
  Every leak shows its evidence, monthly/yearly impact, and confidence.
- **Cashflow forecast** — projected balance to your next payday, the lowest
  point, and the "if you plug these leaks" scenario side by side.
- **Approval actions** — negotiation and dispute drafts, cancellation
  messages, habit caps. You approve or reject; PLUG remembers and never nags
  about a rejected leak again.
- **Memory that learns** — decisions and plugged leaks are stored (Pinecone
  when the connector is live, labelled local fallback otherwise), with a
  running total of money saved.
- **Night patrol** — a schedulable endpoint (`POST /api/patrol`) that runs
  the hunt and writes your morning briefing. A "Run night patrol now" button
  demos it live.
- **Voice** — ask "Where did my money go?" and hear the briefing read aloud
  (Deepgram STT/TTS when live, browser speech labelled as demo otherwise).
- **Receipts** — upload a receipt photo; OCR via the model connector when
  live, honest manual entry when not.
- **Archive** — monthly report with evidence, archived to Box with the file
  id shown (local demo archive, labelled, when Box is not connected).
  Archiving always needs explicit approval.

## Zero-key proof

No API key ever enters the Sprite. PLUG discovers Sprites connectors
(`sprite-env connectors find <name> --json`) and calls their gateways with
**no Authorization header** — the gateway identifies the Sprite and attaches
the stored key outside it. The UI shows every connector as LIVE or DEMO,
honestly. With no connectors connected, PLUG still works fully on its
deterministic engine and labels every fallback.

| Connector | Role |
|---|---|
| Box | Archive monthly report + receipt evidence (file id shown) |
| Pinecone | Long-term memory: decisions, plugged leaks, total saved (namespace `plug`) |
| Deepgram | Voice note in (STT), morning briefing out (TTS) |
| Gemini / OpenRouter | Receipt OCR, draft polish |
| WorkOS | Optional sign-in; guest mode always works |

## Run it

```sh
node server.js          # http://localhost:8080
npm test                # smoke tests: engine, forecast, approval flow
```

Click **Load demo month** for a realistic three-month household dataset, or
paste your own transactions as CSV (`date,name,amount,category,note`).

## Deploy on a Sprite

Push this folder to the Sprite, run `./setup.sh` (verifies Node, nothing to
install), and start `node server.js` as a service on port 8080. Connect the
Box, Pinecone, and Deepgram connectors in the Fly.io dashboard and grant
them to the Sprite; PLUG detects them on boot and the status pills flip from
DEMO to LIVE. Schedule `POST /api/patrol` nightly with a Sprite automation
for the morning briefing.

## Honest limits

- Leak detection is deterministic rules over transaction history; it needs
  roughly two to three months of data to spot duplicates and price rises.
- PLUG prepares actions but never sends anything externally itself —
  approval-gated by design.
- Forecast spreads monthly commitments evenly and uses your recent daily
  burn; it is a planning estimate, not a bank guarantee.
