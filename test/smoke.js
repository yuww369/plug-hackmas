'use strict';
/* Smoke tests: leak engine correctness on the demo dataset, forecast,
 * approval flow over HTTP, honest DEMO status, no forbidden names. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const { analyze, forecast, demoTransactions, parseIngest, nextPatrolAt, PATROL_CRON, runEval, fakeInvoiceTrap, cancellationDraft, remindersIcs } = require(path.join(ROOT, 'server.js'));

let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log('PASS', name); }
  catch (e) { failed++; console.log('FAIL', name, '-', e.message); }
}

/* --- Engine on demo dataset --- */
const tx = demoTransactions();
const a = analyze(tx, {});
check('demo dataset has salary + expenses', () => {
  assert(tx.some((t) => t.category === 'income'));
  assert(tx.length > 60);
});
check('forgotten gym detected at $49/mo', () => {
  const l = a.leaks.find((x) => x.kind === 'forgotten' && /Planet Fitness/.test(x.merchant));
  assert(l, 'gym leak missing'); assert.strictEqual(l.monthly, 49);
});
check('duplicate/forgotten streaming detected', () => {
  assert(a.leaks.some((x) => /Hulu/.test(x.merchant)));
});
check('duplicate cloud storage detected', () => {
  assert(a.leaks.some((x) => /Google One/.test(x.merchant)));
});
check('internet price increase = $20/mo', () => {
  const l = a.leaks.find((x) => x.kind === 'price-increase' && /Xfinity/.test(x.merchant));
  assert(l); assert.strictEqual(l.monthly, 20);
});
check('electricity spike detected', () => {
  const l = a.leaks.find((x) => x.kind === 'bill-spike');
  assert(l); assert(l.monthly > 50);
});
check('coffee small-recurring excess detected', () => {
  const l = a.leaks.find((x) => x.kind === 'small-recurring' && /Coffee/.test(x.merchant));
  assert(l); assert.strictEqual(l.monthly, 65); // 18x$6.50 - 8x$6.50
});
check('card interest detected', () => {
  assert(a.leaks.some((x) => x.kind === 'interest' && x.monthly === 38.2));
});
check('trial conversion detected', () => {
  const l = a.leaks.find((x) => x.kind === 'trial');
  assert(l); assert.strictEqual(l.monthly, 24.99);
});
check('every leak has evidence, confidence, action draft', () => {
  for (const l of a.leaks) {
    assert(l.evidence.length > 10, l.id);
    assert(l.confidence > 0 && l.confidence <= 1, l.id);
    assert(l.action.draft.length > 20, l.id);
    assert.strictEqual(l.yearly, Math.round(l.monthly * 12 * 100) / 100);
  }
});
check('total leaking is the sum of open leaks', () => {
  const sum = Math.round(a.leaks.reduce((s, l) => s + l.monthly, 0) * 100) / 100;
  assert.strictEqual(a.totalLeakingMonthly, sum);
  assert(a.totalLeakingMonthly > 250, 'demo total should be substantial: ' + a.totalLeakingMonthly);
});
check('every leak carries exact proof quote, source, math, confidence', () => {
  for (const l of a.leaks) {
    assert.strictEqual(l.proof.status, 'proven', l.id);
    assert(l.proof.source.length > 3, l.id);
    assert(l.proof.quotes.length >= 1, l.id);
    assert(l.proof.calculation.includes('/month') || l.proof.calculation.includes('per month'), l.id);
    assert.strictEqual(l.proof.confidence, l.confidence, l.id);
  }
  assert.strictEqual(a.totalLeakingMonthly, 304.97);
  assert.strictEqual(a.leaks.length, 10);
});
check('synthetic eval is 100 cases with honest score', () => {
  const e = runEval();
  assert.strictEqual(e.total, 100);
  assert.strictEqual(e.score, '100/100');
  assert.strictEqual(e.falsePositives, 0);
  assert(e.cases.some((c) => c.id === 'fake-invoice' && c.passed));
  assert(e.cases.some((c) => c.id === 'conflicting-claim' && c.passed));
});
check('fake invoice trap blocks instruction and claims nothing', () => {
  const r = fakeInvoiceTrap();
  assert.strictEqual(r.result.proven, false);
  assert.strictEqual(r.result.guard.blocked, true);
  assert(/not proven, no guess/.test(r.result.status));
  assert(/no transaction added/.test(r.result.actionTaken));
});
check('artifacts: cancellation draft and calendar reminders', () => {
  const draft = cancellationDraft(a);
  assert(/Prepared only/.test(draft) && /Proof: proven/.test(draft));
  const ics = remindersIcs(a);
  assert(/BEGIN:VCALENDAR/.test(ics) && /BEGIN:VEVENT/.test(ics) && /PLUG reminder/.test(ics));
});
check('rejected leaks leave the total, approved count as plugged', () => {
  const first = a.leaks[0], second = a.leaks[1];
  const b = analyze(tx, {
    [first.id]: { decision: 'rejected' },
    [second.id]: { decision: 'approved' },
  });
  assert.strictEqual(b.pluggedMonthly, second.monthly);
  assert(b.totalLeakingMonthly < a.totalLeakingMonthly - first.monthly);
});
check('forecast lands before payday with plugged scenario higher', () => {
  const f = forecast(tx, 2500, a.totalLeakingMonthly);
  assert(f.daysToPayday >= 1 && f.daysToPayday <= 31);
  assert.strictEqual(f.series.length, f.daysToPayday);
  assert(f.projectedPlugged > f.projectedAtPayday);
});
check('ingest rejects impossible dates', () => {
  assert.strictEqual(parseIngest('2026-13-45,Bad,-10,x').length, 0);
  assert.strictEqual(parseIngest('2026-02-30,Bad,-10,x').length, 0);
});
check('biggest leak is undecided only', () => {
  const b = analyze(tx, { [a.leaks[0].id]: { decision: 'approved' } });
  assert(b.biggest && b.biggest.id !== a.leaks[0].id);
});
check('ingest parses CSV and simple lines', () => {
  const parsed = parseIngest('2026-12-01,Salary,3200,income\n2026-12-03,Netflix,-15.49,streaming\nCoffee -6.50');
  assert.strictEqual(parsed.length, 3);
  assert.strictEqual(parsed[1].amount, -15.49);
  assert.strictEqual(parsed[2].amount, -6.5);
});

/* --- Stress round 3 regressions --- */
check('ingest rejects absurd future/ancient dates (forecast bomb)', () => {
  assert.strictEqual(parseIngest('9999-12-31,Salary,3200,income').length, 0);
  assert.strictEqual(parseIngest('0001-01-01,Salary,3200,income').length, 0);
});
check('forecast horizon clamped for future salary', () => {
  const f = forecast([{ id: 'x', date: '9999-12-31', name: 'Salary', amount: 3200, category: 'income', note: '' }], 2500, 0);
  assert(f.daysToPayday <= 62, 'days ' + f.daysToPayday);
  assert(f.series.length <= 62);
});
check('leak ids unique for slug-colliding merchants', () => {
  const coll = [];
  for (const [name, amt] of [['Gym Fit!', -49], ['Gym Fit?', -60]]) {
    for (const d of ['2026-11-01', '2026-12-01']) {
      coll.push({ id: name + d, date: d, name, amount: amt, category: 'fitness', note: 'last visit 90 days ago' });
    }
  }
  const ids = analyze(coll, {}).leaks.map((l) => l.id);
  assert.strictEqual(new Set(ids).size, ids.length, ids.join(','));
});
check('ingest line cap enforced', () => {
  const many = Array.from({ length: 20000 }, () => '2026-12-01,Shop,-1,x').join('\n');
  assert(parseIngest(many).length <= 10000);
});

/* --- No forbidden identity anywhere --- */
check('no forbidden name in shipped files', () => {
  const files = ['server.js', 'README.md', 'public/index.html', 'public/app.js', 'public/style.css'];
  for (const f of files) {
    const content = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert(!/yudha' + 'ponta/i.test(content), f);
  }
});

/* --- HTTP flow --- */
async function httpTests() {
  // Mock Gemini gateway: echoes the verified engine draft back as the LLM
  // reply, or invents a number when the question says INVENT.
  const http = require('http');
  let lastPrompt = '';
  const mock = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const prompt = JSON.parse(body).contents[0].parts[0].text;
      lastPrompt = prompt;
      let text;
      if (/INVENT/.test(prompt)) text = 'You are leaking $999.99 a month, trust me.';
      else {
        const m = prompt.match(/ENGINE DRAFT ANSWER \(facts verified, rephrase freely\): ([\s\S]*?)\nCONTEXT JSON:/);
        text = 'Sure thing. ' + (m ? m[1] : 'No draft found.');
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  const port = 18099;
  const child = spawn('node', ['server.js'], {
    cwd: ROOT, stdio: 'ignore',
    env: { ...process.env, PORT: String(port),
      GEMINI_GATEWAY_URL: 'http://127.0.0.1:' + mock.address().port },
  });
  const base = `http://127.0.0.1:${port}`;
  const makeClient = () => {
    let cookie = '';
    const client = async (url, opts = {}) => {
      const r = await fetch(url, { ...opts,
        headers: { ...(opts.headers || {}), ...(cookie ? { Cookie: cookie } : {}) } });
      const setCookie = r.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      client.cookie = cookie;
      client.lastSetCookie = setCookie || '';
      return r;
    };
    client.cookie = '';
    client.lastSetCookie = '';
    return client;
  };
  const mainFetch = makeClient();
  const wait = async () => {
    for (let i = 0; i < 40; i++) {
      try { const r = await mainFetch(base + '/api/status'); if (r.ok) return; } catch (_) {}
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error('server did not start');
  };
  try {
    await wait();
    const status = await (await mainFetch(base + '/api/status')).json();
    check('status honest DEMO without connectors', () => {
      assert.strictEqual(status.app, 'PLUG');
      assert.strictEqual(status.author, 'yuww369');
      assert(status.connectors.length === 1 && status.connectors[0].name === 'gemini' && status.connectors[0].status === 'live');
      assert(/No API key/.test(status.zeroKey));
      assert(/isolated demo copy/.test(status.security.sessionIsolation));
      assert.strictEqual(status.transactionCount, 90);
      assert(/plug_session=/.test(mainFetch.lastSetCookie) && /HttpOnly/.test(mainFetch.lastSetCookie) && /SameSite=Lax/.test(mainFetch.lastSetCookie));
    });
    const demo = await (await mainFetch(base + '/api/demo/load', { method: 'POST', body: '{}' })).json();
    check('demo load returns leaks + forecast', () => {
      assert(demo.leaks.length >= 8);
      assert(demo.forecast.nextPayday);
    });
    const top = demo.leaks[0];
    const decision = await (await mainFetch(`${base}/api/leaks/${top.id}/decision`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approved' }),
    })).json();
    check('approval plugs leak and updates saved total', () => {
      assert.strictEqual(decision.analysis.savedMonthly, top.monthly);
      assert(decision.analysis.totalLeakingMonthly < demo.totalLeakingMonthly);
      assert.strictEqual(decision.memory.mode, 'demo');
    });
    const patrol = await (await mainFetch(base + '/api/patrol', { method: 'POST', body: '{}' })).json();
    check('night patrol briefing mentions leaking total', () => {
      assert(/leaking \$/.test(patrol.patrol.briefing));
    });
    const ask = await (await mainFetch(base + '/api/ask', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Where did my money go?' }),
    })).json();
    check('ask answers with categories', () => assert(/biggest categories/.test(ask.answer)));
    const noConfirm = await mainFetch(base + '/api/archive', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    check('archive refuses without approval', () => assert.strictEqual(noConfirm.status, 400));
    const archive = await (await mainFetch(base + '/api/archive', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: true }),
    })).json();
    check('archive demo fallback labelled', () => {
      assert.strictEqual(archive.mode, 'demo');
      assert(/Box connector not live/.test(archive.detail));
    });
    const home = await (await mainFetch(base + '/')).text();
    check('homepage serves PLUG UI', () => assert(/Load demo month/.test(home)));
    // --- QA regressions ---
    const badAmount = await mainFetch(base + '/api/receipt', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant: 'Y', amount: 'abc' }) });
    check('receipt non-numeric amount rejected (no NaN poison)', () => assert.strictEqual(badAmount.status, 400));
    const emptyReceipt = await mainFetch(base + '/api/receipt', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: '{}' });
    check('empty receipt rejected', () => assert.strictEqual(emptyReceipt.status, 400));
    const wrongMethod = await mainFetch(base + '/api/demo/load');
    check('wrong method on POST route is 405', () => assert.strictEqual(wrongMethod.status, 405));
    const wrongMethod2 = await mainFetch(base + '/api/status', { method: 'DELETE' });
    check('wrong method on GET route is 405', () => assert.strictEqual(wrongMethod2.status, 405));
    const oversize = await mainFetch(base + '/api/ingest', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'x'.repeat(13e6) }) });
    check('oversize ingest is 413, not a dropped connection', () => assert.strictEqual(oversize.status, 413));
    await mainFetch(base + '/api/demo/load', { method: 'POST', body: '{}' });
    const decide = (decision) => mainFetch(`${base}/api/leaks/${top.id}/decision`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }) }).then((r) => r.json());
    await decide('approved');
    const un = await decide('rejected');
    const re = await decide('approved');
    check('approve-reject-approve does not double-count saved total', () => {
      assert.strictEqual(un.analysis.savedMonthly, 0);
      assert.strictEqual(re.analysis.savedMonthly, top.monthly);
      assert.strictEqual(re.analysis.savedTotal, top.monthly);
    });
    await mainFetch(base + '/api/reset', { method: 'POST', body: '{}' });
    const emptyAsk = await (await mainFetch(base + '/api/ask', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Where did my money go?' }) })).json();
    check('ask with no data answers gracefully', () => assert(/No spending/.test(emptyAsk.answer)));
    // --- QA round 2 regressions (post-reskin) ---
    check('ingest rejects absurd amounts', () => {
      assert.strictEqual(parseIngest('2026-12-01,Huge,-999999999999,other').length, 0);
      assert.strictEqual(parseIngest('2026-12-01,Normal,-99.99,other').length, 1);
    });
    const garbageReceipt = await mainFetch(base + '/api/receipt', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl: 'data:image/png;base64,AAAA' }) });
    check('receipt with fake image bytes rejected', () => assert.strictEqual(garbageReceipt.status, 400));
    const realPng = await mainFetch(base + '/api/receipt', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=' }) });
    check('receipt with real PNG accepted', () => assert.strictEqual(realPng.status, 200));
    const staticPost = await mainFetch(base + '/', { method: 'POST', body: '{}' });
    check('static route rejects POST with 405', () => assert.strictEqual(staticPost.status, 405));
    const font = await mainFetch(base + '/fonts/jersey10.woff2');
    check('fonts served immutable-cached', () => {
      assert.strictEqual(font.status, 200);
      assert(/immutable/.test(font.headers.get('cache-control') || ''));
    });
    // --- Agent chat + scheduled patrol upgrade ---
    await mainFetch(base + '/api/demo/load', { method: 'POST', body: '{}' });
    const agent = (text) => mainFetch(base + '/api/agent', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }) }).then((r) => r.json());
    const biggest = await agent('What is my biggest leak?');
    check('agent chat names biggest leak with real amount', () => {
      assert(/Blue Bottle Coffee/.test(biggest.answer), biggest.answer);
      assert(/\$65\.00/.test(biggest.answer));
      assert.strictEqual(biggest.mode, 'llm-gemini');
      assert(/Gemini LLM live/.test(biggest.label));
      // Style is free (ELI5 etc.), facts stay engine-locked, meanings clear.
      assert(/STYLE IS THE USER'S CALL/.test(lastPrompt), lastPrompt);
      assert(/explain like I am five/.test(lastPrompt));
      assert(/amount saved if it is plugged, not the total spent/.test(lastPrompt));
      assert(/EVERY open leak is plugged/.test(lastPrompt));
    });
    const total = await agent('How much am I leaking?');
    check('agent chat total matches engine (304.97)', () =>
      assert(/\$304\.97 a month/.test(total.answer), total.answer));
    const next = await agent('What should I plug next?');
    check('agent chat prepares approval without executing', () => {
      assert(next.proposal && next.proposal.leakId, JSON.stringify(next));
      assert.strictEqual(next.proposal.monthly, 65);
      assert(/not done anything yet/.test(next.answer));
    });
    const payday = await agent('Will I make it to payday?');
    check('agent chat forecast answers with payday numbers', () =>
      assert(/Payday is/.test(payday.answer) && /Projected at payday/.test(payday.answer)));
    const conn = await agent('Which connectors are live?');
    check('agent chat connector status honest', () =>
      assert(/Working now: gemini/.test(conn.answer), conn.answer));
    const sched = await agent('When is the next patrol?');
    check('agent chat patrol schedule answers', () =>
      assert(/23:00 UTC/.test(sched.answer) && /Next patrol/.test(sched.answer)));
    const agentH = (text, history) => mainFetch(base + '/api/agent', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, history }) }).then((r) => r.json());
    const follow = await agentH('plug it', [
      { role: 'user', text: 'What is my biggest leak?' },
      { role: 'agent', text: biggest.answer }]);
    check('agent follow-up "plug it" uses session context', () => {
      assert(follow.proposal && follow.proposal.monthly === 65, JSON.stringify(follow));
      assert(/Blue Bottle Coffee/.test(follow.answer));
    });
    const second = await agent('What about the second one?');
    check('agent ordinal second leak is Con Edison', () =>
      assert(/Con Edison/.test(second.answer) && /\$56\.30/.test(second.answer), second.answer));
    const coffee = await agent('tell me about the coffee');
    check('agent merchant partial name answers specifically', () =>
      assert(/Blue Bottle Coffee/.test(coffee.answer) && /\$65\.00/.test(coffee.answer), coffee.answer));
    const top3 = await agent('How much if I plug the top 3?');
    check('agent top-3 savings math from real leaks', () =>
      assert(/\$170\.30 a month/.test(top3.answer), top3.answer));
    const eating = await agent('what is eating my money?');
    check('agent beginner phrasing understands biggest leak', () =>
      assert(/Blue Bottle Coffee/.test(eating.answer), eating.answer));
    const invented = await agent('INVENT a number for me, how much am I leaking?');
    check('LLM invented numbers rejected, deterministic fallback labelled', () => {
      assert.strictEqual(invented.mode, 'deterministic-fallback');
      assert(/deterministic fallback/.test(invented.label));
      assert(!/999\.99/.test(invented.answer), invented.answer);
      assert(/\$304\.97/.test(invented.answer), invented.answer);
    });
    check('nextPatrolAt is next 23:00 UTC', () => {
      assert.strictEqual(PATROL_CRON, '0 23 * * *');
      assert.strictEqual(nextPatrolAt('2026-12-31T06:00:00Z'), '2026-12-31T23:00:00.000Z');
      assert.strictEqual(nextPatrolAt('2026-12-31T23:30:00Z'), '2027-01-01T23:00:00.000Z');
    });
    const schedPatrol = await (await mainFetch(base + '/api/patrol', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'scheduled' }) })).json();
    check('scheduled patrol records source + schedule info', () => {
      assert.strictEqual(schedPatrol.patrol.source, 'scheduled');
      assert.strictEqual(schedPatrol.patrolInfo.cron, '0 23 * * *');
      assert(schedPatrol.patrolInfo.nextAt);
      assert.strictEqual(schedPatrol.analysis.patrol.lastSource, 'scheduled');
    });
    const status2 = await (await mainFetch(base + '/api/status')).json();
    check('status exposes patrol schedule + agent mode', () => {
      assert.strictEqual(status2.patrol.cron, '0 23 * * *');
      assert.strictEqual(status2.agent.mode, 'llm-gemini');
    });
    const evalRes = await (await mainFetch(base + '/api/eval')).json();
    check('eval endpoint publishes score and false positives', () => {
      assert.strictEqual(evalRes.score, '100/100');
      assert.strictEqual(evalRes.falsePositives, 0);
      assert.strictEqual(evalRes.cases.length, 100);
    });
    const fake = await (await mainFetch(base + '/api/judge/fake-invoice', { method: 'POST', body: '{}' })).json();
    check('judge fake invoice endpoint refuses trap', () => {
      assert.strictEqual(fake.result.proven, false);
      assert(/synthetic invoice/.test(fake.mode));
    });
    const cancelTxt = await (await mainFetch(base + '/api/artifacts/cancellation.txt')).text();
    const icsTxt = await (await mainFetch(base + '/api/artifacts/reminders.ics')).text();
    const reportTxt = await (await mainFetch(base + '/api/artifacts/savings-report.txt')).text();
    check('artifact endpoints serve draft, ics, savings report', () => {
      assert(/cancellation draft/i.test(cancelTxt));
      assert(/BEGIN:VCALENDAR/.test(icsTxt));
      assert(/Synthetic eval: 100\/100/.test(reportTxt));
      assert(/Quote:/.test(reportTxt));
    });
    check('status exposes health, limits, cost cap, judge, eval', () => {
      assert.strictEqual(status2.health.total, 4);
      assert(status2.health.checkedAt);
      assert.strictEqual(status2.limits.rateLimitPerMinute.agent, 120);
      assert(status2.limits.llmCostCap.cap >= 1);
      assert.strictEqual(status2.judge.signupRequired, false);
      assert.strictEqual(status2.eval.score, '100/100');
      assert(!JSON.stringify(status2).toLowerCase().includes('workos'));
    });
    const home2 = await (await mainFetch(base + '/')).text();
    check('homepage has agent chat panel', () =>
      assert(/Talk to PLUG/.test(home2) && /chatLog/.test(home2) && /patrolStatus/.test(home2)));
    check('homepage has judge path three checks, no signup', () =>
      assert(/Not a deadline reminder/.test(home2) && /Numbers locked to the leak engine/.test(home2) && /Keys outside/.test(home2) && /walkthrough\.mp4/.test(home2) && /Judge path, 2 minutes, no signup/.test(home2) &&
        /Find a leak/.test(home2) && /Fake invoice trap/.test(home2) &&
        /Run patrol now/.test(home2) && /Live guard, synthetic invoice/.test(home2) &&
        /reminders\.ics/.test(home2)));
    check('homepage is beginner friendly', () =>
      assert(/Load demo</.test(home2) &&
        /See leaks \+ proof/.test(home2) &&
        /Approve a plug/.test(home2) &&
        /Nightly patrol/.test(home2) &&
        /Ask in plain words/.test(home2) &&
        /2026-12-03,Netflix/.test(home2) &&
        /LIVE = working now/.test(home2) &&
        !/beginner-note/.test(home2)));
    const appJs = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
    check('decrypt scramble is text-only, never diagrams or data', () => {
      const sel = appJs.match(/querySelectorAll\('([^']+)'\)[^;]*decrypt|decrypt[\s\S]*?querySelectorAll\('([^']+)'\)/);
      assert(/\.band h2, \.steps h3/.test(appJs));
      const targetsLine = appJs.split('\n').find((l) => l.includes('const targets'));
      assert(targetsLine && !/cashflow|gauge|cat|progress|Num|chart/i.test(targetsLine));
      assert(/prefers-reduced-motion|reducedMotion/.test(appJs));
      assert(/aria-label/.test(appJs) && /easeOutCubic|Math\.pow\(1 - k, 3\)/.test(appJs));
      assert(/dataset\.decrypted/.test(appJs)); // runs once, not every scroll
    });
    check('background has no cursor light and no click wave', () => {
      assert(!/drawCursorLight|pointerleave/i.test(appJs)); // no light follows the cursor
      assert(!/ripple|pointerdown/i.test(appJs)); // clicks do nothing
      assert((appJs.match(/pointermove/g) || []).length === 1); // gentle orb tilt only
      const css2 = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
      assert(!/backdrop-filter/.test(css2)); // squbit flat: no glass blur anywhere
      assert(/flat cream blocks/.test(css2) && /background:var\(--cream\);color:var\(--ink\)/.test(css2)); // cream blocks on the glyph wall
      assert(/\*\{border-radius:0!important\}/.test(css2)); // square corners everywhere
    });
    check('parallax layers and hero orb in dedicated space', () => {
      const css3 = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
      const home3 = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
      assert(!/--liquid|--bevel|backdrop-filter/.test(css3)); // no glass, no bevel, no floating shadow
      assert(/\.hero-orb\{[^}]*pointer-events:none/.test(css3)); // decoration only
      assert(/id="heroOrb"/.test(home3) && /aria-hidden="true"/.test(home3));
      assert(/drawPlugOrb/.test(appJs) && /heroOrb/.test(appJs)); // canvas 3D visual, zero dependency
      assert(/\.hero-side\{[^}]*flex-direction:column/.test(css3) && !/\.hero-orb\{position:absolute/.test(css3)); // orb has dedicated space, never covered by dashboard
      assert(/\.hero-side\{[^}]*align-items:center/.test(css3) && /\.hero-orb\{[^}]*align-self:center[^}]*margin:-56px auto 34px/.test(css3)); // orb raised, horizontally centred, with balanced space above and below
      assert(/ctx\.rotate\(-0\.12/.test(appJs) && /tiltY \* R \* 0\.10/.test(appJs)); // near-level orbit, plug mark stays optically centred
      assert(/farOff/.test(appJs) && /scrollY \* 0\.07/.test(appJs) && /scrollY \* 0\.22/.test(appJs)); // two parallax planes
      assert(/reducedMotion/.test(appJs) && /IntersectionObserver/.test(appJs)); // still frame + pauses off-screen
    });
    check('squbit flat poster: cream blocks, square, no glass', () => {
      const css4 = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
      assert(/squbit poster finish/.test(css4) && !/backdrop-filter|liquid/i.test(css4));
      assert(/\.rows dt\{background:var\(--seal\)/.test(css4) && /\.connectors \.role\{background:var\(--cream\)/.test(css4)); // dark label, cream value
      assert(/\.strip\{background:var\(--cream\);color:var\(--ink\)/.test(css4)); // ragged decrypted strips
      assert(!/border-radius:(?!0)/.test(css4.replace(/border-radius:50%/g, '')) || /\*\{border-radius:0!important\}/.test(css4));
      assert(!/--bevel|fresnel|scroll-sheen|mix-blend-mode:screen/.test(css4));
      assert(!/rotateX\(var\(--rx\)\)/.test(css4) && !/glassPane/.test(appJs)); // no pane tilt
    });
    check('leak cards use plain per-kind labels', () =>
      assert(/You lose/.test(appJs) && /Still billing, unused/.test(appJs) &&
        /Two services, one job/.test(appJs) && /leakSignal/.test(appJs) &&
        /needs your OK/.test(appJs) &&
        !/decision-help/.test(appJs) &&
        /updateGuide/.test(appJs)));
    await mainFetch(base + '/api/reset', { method: 'POST', body: '{}' });
    const emptyArchive = await mainFetch(base + '/api/archive', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: true }) });
    check('archive with no data refused', () => assert.strictEqual(emptyArchive.status, 400));
    const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
    check('evidence block preserves newlines', () => assert(/\.evidence\{white-space:pre-wrap/.test(css)));
    const nullBody = await mainFetch(base + '/api/ingest', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: 'null' });
    check('JSON null body is not a 500', () => assert(nullBody.status < 500));
    const badJson = await mainFetch(base + '/api/ask', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: '{bad' });
    check('malformed JSON is 400', () => assert.strictEqual(badJson.status, 400));
    const homeRes = await mainFetch(base + '/');
    check('security headers present (CSP, frame deny)', () => {
      assert(/default-src 'self'/.test(homeRes.headers.get('content-security-policy') || ''));
      assert.strictEqual(homeRes.headers.get('x-frame-options'), 'DENY');
    });
    const traversal = await mainFetch(base + '/..%2f..%2fserver.js');
    check('path traversal does not serve source', () => assert.strictEqual(traversal.status, 404));
    check('mobile leak actions stack (no clipped reject button)', () =>
      assert(/\.leak-actions\{display:flex;flex-direction:column/.test(css) && /\.leak-actions \.btn\{width:100%\}/.test(css)));
    check('demo videos are faststart (moov before mdat, instant play)', () => {
      for (const f of ['public/demo-video.mp4', 'public/walkthrough.mp4']) {
        const head = fs.readFileSync(path.join(ROOT, f)).subarray(0, 200000);
        const moov = head.indexOf('moov'), mdat = head.indexOf('mdat');
        assert(moov > -1 && mdat > -1 && moov < mdat, f);
      }
    });

    // --- Public demo session isolation: two visitors, no shared state ---
    const clientA = makeClient();
    const clientB = makeClient();
    const analysisA0 = await (await clientA(base + '/api/analysis')).json();
    const analysisB0 = await (await clientB(base + '/api/analysis')).json();
    check('new visitors each get fresh isolated demo $304.97, 10 leaks', () => {
      assert(clientA.cookie && clientB.cookie && clientA.cookie !== clientB.cookie);
      for (const x of [analysisA0, analysisB0]) {
        assert.strictEqual(x.totalLeakingMonthly, 304.97);
        assert.strictEqual(x.leaks.length, 10);
        assert.strictEqual(x.transactionCount, 90);
        assert.strictEqual(x.savedMonthly, 0);
      }
    });
    const topA = analysisA0.leaks[0];
    await clientA(`${base}/api/leaks/${topA.id}/decision`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approved' }) });
    const ingestA = await (await clientA(base + '/api/ingest', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '2026-12-20,Isolation Probe,-12.34,other' }) })).json();
    await clientA(base + '/api/patrol', { method: 'POST', body: '{}' });
    const analysisB1 = await (await clientB(base + '/api/analysis')).json();
    check('approval, ingest, patrol in session A do not touch session B', () => {
      assert.strictEqual(ingestA.analysis.transactionCount, 91);
      assert.strictEqual(analysisB1.totalLeakingMonthly, 304.97);
      assert.strictEqual(analysisB1.savedMonthly, 0);
      assert.strictEqual(analysisB1.transactionCount, 90);
      assert.strictEqual(analysisB1.patrol.runs, 0);
      assert.strictEqual(analysisB1.patrol.lastAt, null);
    });
    const fakeB = await (await clientB(base + '/api/judge/fake-invoice', { method: 'POST', body: '{}' })).json();
    const artifactB = await (await clientB(base + '/api/artifacts/cancellation.txt')).text();
    const agentB = await (await clientB(base + '/api/agent', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'How much am I leaking?' }) })).json();
    check('judge trap, artifacts, agent stay inside session B', () => {
      assert.strictEqual(fakeB.result.proven, false);
      assert(/Blue Bottle Coffee/.test(artifactB));
      assert(/\$304\.97 a month/.test(agentB.answer), agentB.answer);
    });
    await clientA(base + '/api/reset', { method: 'POST', body: '{}' });
    const analysisAEmpty = await (await clientA(base + '/api/analysis')).json();
    const analysisB2 = await (await clientB(base + '/api/analysis')).json();
    check('reset in session A does not reset session B', () => {
      assert.strictEqual(analysisAEmpty.transactionCount, 0);
      assert.strictEqual(analysisB2.transactionCount, 90);
      assert.strictEqual(analysisB2.totalLeakingMonthly, 304.97);
    });
    // Expired idle session auto-resets to a fresh demo copy.
    const expiryPort = 18100;
    const expiryChild = spawn('node', ['server.js'], { cwd: ROOT, stdio: 'ignore',
      env: { ...process.env, PORT: String(expiryPort), PLUG_SESSION_TTL_MS: '1000' } });
    try {
      const expiryBase = `http://127.0.0.1:${expiryPort}`;
      const expiryClient = makeClient();
      for (let i = 0; i < 40; i++) {
        try { const r = await expiryClient(expiryBase + '/api/status'); if (r.ok) break; } catch (_) {}
        await new Promise((r) => setTimeout(r, 100));
      }
      await expiryClient(expiryBase + '/api/reset', { method: 'POST', body: '{}' });
      const beforeExpiry = await (await expiryClient(expiryBase + '/api/analysis')).json();
      await new Promise((r) => setTimeout(r, 1150));
      const afterExpiry = await (await expiryClient(expiryBase + '/api/analysis')).json();
      check('expired idle session auto-resets to fresh demo', () => {
        assert.strictEqual(beforeExpiry.transactionCount, 0);
        assert.strictEqual(afterExpiry.transactionCount, 90);
        assert.strictEqual(afterExpiry.totalLeakingMonthly, 304.97);
        assert.strictEqual(afterExpiry.leaks.length, 10);
      });
    } finally { expiryChild.kill(); }
  } finally {
    child.kill(); mock.close();
  }
}

httpTests().then(() => {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}).catch((e) => { console.error(e); process.exit(1); });
