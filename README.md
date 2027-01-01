# PLUG: plug your money leaks

**Live demo:** https://plug-cao76.sprites.app

**Demo video (30s ad):** https://plug-cao76.sprites.app/demo-video.mp4?v=7

**Judge walkthrough (90s):** https://plug-cao76.sprites.app/walkthrough.mp4?v=2

**Judge path (2 min, no signup):** open the live demo, use the Judge path
section. 1) Find a leak, open the biggest proof. 2) Fake invoice trap,
watch PLUG refuse an instruction hidden in a document. 3) Run patrol now,
read the briefing timestamp. Then approve one prepared plug only if you
agree. Nothing moves without approval.

**Synthetic eval:** 100/100 passed, 0 false positives (20 hand-written cases plus 80 generated parameter variations, breakdown by category at the eval endpoint). Live result:
https://plug-cao76.sprites.app/api/eval

**Tests:** 85 passed, 0 failed (`node test/smoke.js`).

**Your money is leaking. PLUG finds it, proves it, and plugs it, with your approval.**

**Not a deadline reminder.** PLUG finds the leak, proves it with an exact
quote from your history, and plugs it only with your approval. Every number
is locked to the deterministic leak engine, never invented by the LLM: a
reply with invented numbers is rejected for the labelled fallback.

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

- **Leak engine**: forgotten subscriptions, duplicate services, quiet price
  increases, utility bill spikes vs your own history, small recurring charges
  that bloat, high-interest card charges, free trials about to convert.
  Every leak shows its evidence, monthly/yearly impact, and confidence.
- **Cashflow forecast**: projected balance to your next payday, the lowest
  point, and the "if you plug these leaks" scenario side by side.
- **Approval actions**: negotiation and dispute drafts, cancellation
  messages, habit caps. You approve or reject; PLUG remembers and never nags
  about a rejected leak again.
- **Memory that learns**: decisions and plugged leaks are stored (isolated Pinecone
  session namespace when the connector is live, labelled local fallback otherwise), with a
  running total of money saved.
- **Agent chat**: talk to PLUG in the UI. Ask for your biggest leak, total
  leaking, payday forecast, or "plug next" and PLUG answers from your live
  analysis and prepares the approval in chat. The Gemini LLM (via the
  Sprites connector, key outside the Sprite) phrases the answer, but every
  number comes from the leak engine and is validated against it, a reply
  with invented numbers is rejected for the deterministic fallback, and the
  label in the UI says which mode answered.
- **Scheduled night patrol**: runs automatically every day at 23:00 UTC
  (06:00 WIB) via a Sprite automation cron (`0 23 * * *`) that calls
  `POST /api/patrol` with `source: "scheduled"`. Last run, next run, and the
  briefing show in the UI and in `GET /api/status`. A "Run night patrol"
  button demos it live.
- **Voice**: ask "Where did my money go?" and hear the briefing read aloud
  (Deepgram STT/TTS when live, browser speech labelled as demo otherwise).
- **Receipts**: upload a receipt photo; OCR via the model connector when
  live, honest manual entry when not.
- **Archive**: monthly report with evidence, archived to Box with the file
  id shown (local demo archive, labelled, when Box is not connected).
  Archiving always needs explicit approval.

## Sprite security, visible in the demo

- **Keys outside the Sprite:** connector gateways attach stored keys
  outside it, PLUG calls them with no Authorization header.
- **Documents are untrusted:** an instruction hidden in a document is
  blocked, labelled **not proven, no guess**, and no transaction is added
  and no approval is executed. Try the fake invoice trap in the Judge path.
- **Human approval:** every plug, archive, and external draft waits for
  explicit approval. Nothing moves alone.
- **Isolated visitor sessions:** every visitor gets their own demo copy in
  an HttpOnly cookie session, no signup. Approvals, resets, patrols,
  ingest, receipts, and agent context change only that copy, never another
  visitor or the shared scheduled-patrol state. Idle sessions expire after
  two hours and the next visit starts from a fresh demo. The scheduled
  patrol is trusted only from loopback inside the Sprite, so a public
  visitor cannot spoof it.
- **Cost cap and rate limits:** LLM daily call cap with usage, plus rate
  limits (agent 120/min, patrol 60/min, heavy 300/min), all exposed in
  `GET /api/status` under `security` and `limits`, and shown on the page.

## Zero-key proof

No API key ever enters the Sprite. PLUG discovers Sprites connectors
(`sprite-env connectors find <name>`) and calls their gateways with
**no Authorization header**: the gateway identifies the Sprite and attaches
the stored key outside it. The UI shows every connector as LIVE or DEMO,
honestly. With no connectors connected, PLUG still works fully on its
deterministic engine and labels every fallback.

| Connector | Role |
|---|---|
| Box | Archive monthly report + receipt evidence (file id shown) |
| Pinecone | Long-term memory: decisions, plugged leaks, total saved (namespace `plug`) |
| Deepgram | Voice note in (STT), morning briefing out (TTS) |
| Gemini | Agent chat LLM + receipt OCR (numbers validated against the engine) |

## Proof, eval, artifacts

Every leak card shows an exact source quote, the source name, monthly and
yearly math, and confidence. If PLUG cannot prove a claim from transaction
history, it says **not proven, no guess** and claims no saving. The fake
invoice trap is a live guard on a synthetic invoice: instructions inside a
document are treated as untrusted data, blocked, and no transaction is
added and no approval is executed.

The honest synthetic eval covers duplicates, price increases, unused
subscriptions, trials, bill spikes, small recurring charges, interest,
fake invoices with malicious instructions, conflicting documents, and
false positive guards: 20 hand-written cases plus 80 generated parameter
variations (amounts, unused days, categories, spike ratios, charge counts,
trial prices, adversarial phrasings), all run live through the same
engine. Current published result: **100/100 passed, 0 false positives**,
with a per-category breakdown, at `/api/eval`, in `/api/status`, and in
the Judge path section. The score is whatever the engine actually scores,
published as run.

Artifacts, prepared only and never sent without approval:

- Cancellation draft: `/api/artifacts/cancellation.txt`
- Calendar reminders before renewal: `/api/artifacts/reminders.ics`
- Savings report: `/api/artifacts/savings-report.txt`
- Box archive: approve in the UI and the savings report is archived to Box
  when the Box connector is live, with the file id shown. Local fallback is
  labelled DEMO when Box is not live.

## Live vs simulation, health, limits

| Part | Mode |
|---|---|
| Leak engine, proof, forecast, patrol, eval, fake invoice guard | Live deterministic engine |
| Demo transactions and fake invoice | Synthetic data, labelled in the UI |
| Box, Pinecone, Deepgram, Gemini | Live only when connector discovery finds a gateway, shown in `/api/status` health |
| WorkOS | Not used, not claimed live, no signup needed |

`GET /api/status` exposes connector health with checked timestamp, last
and next patrol, eval score, rate limits, LLM daily cost cap and usage,
and reset instructions. Public demo limits: 20,000 stored transactions,
10,000 ingest lines per paste, agent 120 requests per minute, patrol
60 requests per minute, heavy ingest, receipt, and archive requests
300 per minute. Reset only your own isolated demo copy from the Judge path section, the
footer, or `POST /api/reset`.

## Run it

```sh
node server.js          # http://localhost:8080
npm test                # smoke tests: engine, forecast, approval, agent chat, patrol, judge, eval, artifacts, session isolation (85 checks)
```

Click **Load demo month** for a realistic three-month household dataset, or
paste your own transactions as CSV (`date,name,amount,category,note`).

## Deploy on a Sprite

Push this folder to the Sprite, run `./setup.sh` (verifies Node, nothing to
install), and start `node server.js` as a service on port 8080. Connect the
Box, Pinecone, and Deepgram connectors in the Fly.io dashboard and grant
them to the Sprite; PLUG detects them on boot and the status pills flip from
DEMO to LIVE. Create the nightly Sprite automation:
`sprite-env automation create plug-night-patrol --cron '0 23 * * *' --exec -- /bin/sh -lc 'curl -fsS -X POST -H "Content-Type: application/json" -d "{\"source\":\"scheduled\"}" http://127.0.0.1:8080/api/patrol'`

## Demo video

[Watch the 30-second ad video](https://plug-cao76.sprites.app/demo-video.mp4?v=7): the
PLUG orb finds $304.97 a month in leaks, proves each one, answers in chat,
and plugs it with your approval, with Box, Pinecone, Deepgram, and Gemini
connectors live.

[Watch the 90-second judge walkthrough](https://plug-cao76.sprites.app/walkthrough.mp4?v=2):
the Judge path end to end, find a leak with proof, the fake invoice trap
refused, approval, artifacts, Sprite security, the 100-case eval, live
connectors, and the nightly patrol.

![PLUG agent chat](demo-output/plug-upgrade-agent.png)

## Honest limits

- Leak detection is deterministic rules over transaction history; it needs
  roughly two to three months of data to spot duplicates and price rises.
- PLUG prepares actions but never sends anything externally itself,
  approval-gated by design.
- Forecast spreads monthly commitments evenly and uses your recent daily
  burn; it is a planning estimate, not a bank guarantee.
